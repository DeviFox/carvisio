"use client";

import { api, ApiError, type GarageSnapshot, type GuestJournalSubmission, type GuestVehicleSubmission } from "./api";
import { useAuth } from "./auth";
import { useGarage } from "./store";
import type { ID, Vehicle } from "./types";

const legacyOutbox = "carvisio.guest-vehicle.v1.";
const journalOutbox = "carvisio.guest-journal.outbox.v1.";
const syncedPrefix = "carvisio.guest-journal.synced.v1.";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type JournalEntry = { fingerprint: string; submission: GuestJournalSubmission };
type OutboxEntry = GuestVehicleSubmission | JournalEntry;
type SyncMark = { fingerprint: string; revision: number };

async function digest(value: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function submissionId(id: ID): Promise<ID> {
  if (uuid.test(id)) return id;
  // Same stable ID used when older cars were first backfilled.
  const hash = await digest("carvisio.guest-vehicle:" + id);
  const variant = ((parseInt(hash[16], 16) & 3) | 8).toString(16);
  return [hash.slice(0, 8), hash.slice(8, 12), "8" + hash.slice(13, 16), variant + hash.slice(17, 20), hash.slice(20, 32)].join("-");
}

function snapshot(state: GarageSnapshot, vehicle: Vehicle): GarageSnapshot {
  const belongsToCar = (item: { vehicleId: ID }) => item.vehicleId === vehicle.id;
  const components = state.components.filter(belongsToCar);
  const componentIds = new Set(components.map((c) => c.id));
  return {
    vehicles: [vehicle],
    systems: state.systems.filter(belongsToCar),
    components,
    installedParts: state.installedParts.filter((p) => componentIds.has(p.componentId)),
    events: state.events.filter(belongsToCar),
    mileageHistory: state.mileageHistory.filter(belongsToCar),
    inspections: state.inspections.filter((i) => componentIds.has(i.componentId)),
    reminders: state.reminders.filter(belongsToCar),
  };
}

function readMark(id: ID): SyncMark | null {
  try {
    return JSON.parse(localStorage.getItem(syncedPrefix + id) ?? "null");
  } catch {
    return null;
  }
}

export function startGuestVehicleSync() {
  const pending = new Map<string, OutboxEntry>();
  const seen = new Map<ID, string>();
  let active = true;
  let sending = false;
  let scanning = false;
  let revision = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(journalOutbox) && !key?.startsWith(legacyOutbox)) continue;
      try {
        const entry = JSON.parse(localStorage.getItem(key) ?? "null") as OutboxEntry | null;
        if (entry && ("submission" in entry ? entry.submission?.submissionId : entry.submissionId)) {
          pending.set(key, entry);
        }
      } catch {
        // A damaged entry does not block the rest of the queue.
      }
    }
  } catch {
    // The active tab can still queue submissions in memory.
  }

  function remove(key: string) {
    pending.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      // Replaying an acknowledged submission is harmless.
    }
  }

  async function flush() {
    if (!active || sending || !navigator.onLine) return;
    clearTimeout(retry);
    sending = true;
    try {
      for (const [key, entry] of pending) {
        if (!active) break;
        try {
          if ("submission" in entry) {
            const { submission, fingerprint } = entry;
            await api.submitGuestJournal(submission);
            const { submissionId: id, revision } = submission;
            if (revision > (readMark(id)?.revision ?? 0)) {
              try {
                localStorage.setItem(syncedPrefix + id, JSON.stringify({ fingerprint, revision }));
              } catch {
                // The server still deduplicates by ID and revision.
              }
            }
          } else {
            await api.submitGuestVehicle(entry);
          }
        } catch (err) {
          const invalid = err instanceof ApiError && [400, 413, 422].includes(err.status);
          if (!invalid) {
            if (active) retry = setTimeout(flush, 60_000);
            break;
          }
        }
        remove(key);
      }
    } finally {
      sending = false;
    }
  }

  async function queue(vehicleId: ID, garage: GarageSnapshot, serialized: string) {
    const [id, fingerprint] = await Promise.all([submissionId(vehicleId), digest(serialized)]);
    if (!active || seen.get(vehicleId) !== serialized) return;
    const mark = readMark(id);
    const previous = [...pending].filter(
      (entry): entry is [string, JournalEntry] =>
        "submission" in entry[1] && entry[1].submission.submissionId === id,
    );
    const latest = previous.reduce<SyncMark | null>((mark, [, entry]) => {
      const { revision } = entry.submission;
      return !mark || revision > mark.revision ? { fingerprint: entry.fingerprint, revision } : mark;
    }, mark);
    if (latest?.fingerprint === fingerprint) return;

    revision = Math.max(Date.now(), (latest?.revision ?? 0) + 1, revision + 1);
    const entry: JournalEntry = { fingerprint, submission: { submissionId: id, revision, garage } };
    const key = journalOutbox + id + "." + revision + "." + fingerprint;
    pending.set(key, entry);
    try {
      localStorage.setItem(key, JSON.stringify(entry));
      for (const [previousKey] of previous) remove(previousKey);
    } catch {
      // Keep earlier persisted entries until the replacement can be saved.
    }
    void flush();
  }

  function scan() {
    scanning = false;
    if (!active || useAuth.getState().status !== "guest" || useGarage.persist?.hasHydrated() === false) return;
    const state = useGarage.getState();
    if (state.ownerId !== null) return;
    const cars = new Set<ID>();
    for (const vehicle of state.vehicles) {
      if (vehicle.isDemo) continue;
      cars.add(vehicle.id);
      const garage = snapshot(state, vehicle);
      const serialized = JSON.stringify(garage);
      if (seen.get(vehicle.id) === serialized) continue;
      seen.set(vehicle.id, serialized);
      void queue(vehicle.id, garage, serialized).catch(() => {
        // A browser without Web Crypto can still use its local garage.
        if (seen.get(vehicle.id) === serialized) seen.delete(vehicle.id);
      });
    }
    for (const id of seen.keys()) if (!cars.has(id)) seen.delete(id);
  }

  function scheduleScan() {
    if (scanning) return;
    scanning = true;
    queueMicrotask(scan);
  }

  const onVisible = () => {
    if (document.visibilityState !== "visible") return;
    scheduleScan();
    void flush();
  };
  const unsubscribeStore = useGarage.subscribe((state, previous) => {
    if (
      state.ownerId !== previous.ownerId || state.vehicles !== previous.vehicles ||
      state.events !== previous.events || state.systems !== previous.systems ||
      state.components !== previous.components || state.installedParts !== previous.installedParts ||
      state.mileageHistory !== previous.mileageHistory || state.inspections !== previous.inspections ||
      state.reminders !== previous.reminders
    ) scheduleScan();
  });
  const unsubscribeAuth = useAuth.subscribe((state, previous) => {
    if (state.status !== previous.status) scheduleScan();
  });
  const unsubscribeHydration = useGarage.persist?.onFinishHydration(scheduleScan);
  window.addEventListener("online", flush);
  document.addEventListener("visibilitychange", onVisible);
  scheduleScan();
  void flush();
  return () => {
    active = false;
    clearTimeout(retry);
    unsubscribeStore();
    unsubscribeAuth();
    unsubscribeHydration?.();
    window.removeEventListener("online", flush);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
