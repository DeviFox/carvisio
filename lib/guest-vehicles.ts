"use client";

import { api, ApiError, type GuestVehicleFields, type GuestVehicleSubmission } from "./api";
import { useAuth } from "./auth";
import { useGarage } from "./store";
import type { ID, Vehicle } from "./types";

const storagePrefix = "carvisio.guest-vehicle.v1.";
const submittedPrefix = "carvisio.guest-vehicle.submitted.v1.";
// The first client that could submit guest cars (1b7a6b6) used random IDs.
// Only earlier cars can be recovered without duplicating those submissions.
const firstGuestSubmissions = Date.parse("2026-11-27T04:16:05Z");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pending = new Map<string, GuestVehicleSubmission>();
const submitted = new Set<ID>();
let sending = false;

function wasSubmitted(id: ID): boolean {
  if (submitted.has(id)) return true;
  try {
    return localStorage.getItem(submittedPrefix + id) !== null;
  } catch {
    return false;
  }
}

function queueVehicle(fields: GuestVehicleFields, id: ID) {
  if (useAuth.getState().status !== "guest" || useGarage.getState().ownerId !== null) return;
  if (pending.has(id) || wasSubmitted(id)) return;
  const { make, model, year, fuelType, engine, bodyType, vin, currentMileageKm } = fields;
  const submission = { submissionId: id, make, model, year, fuelType, engine, bodyType, vin, currentMileageKm };
  pending.set(id, submission);
  try {
    localStorage.setItem(storagePrefix + id, JSON.stringify(submission));
  } catch {
    // The active tab can still send the submission.
  }
  void flush();
}

export function recordGuestVehicle(vehicle: Vehicle) {
  if (useGarage.getState().ownerId !== null) return;
  const auth = useAuth.getState();
  if (auth.status === "guest") queueVehicle(vehicle, vehicle.id);
  if (auth.status === "unknown") {
    const unsubscribe = useAuth.subscribe(({ status }) => {
      if (status === "unknown") return;
      unsubscribe();
      if (status === "guest") queueVehicle(vehicle, vehicle.id);
    });
    auth.load();
  }
}

async function legacySubmissionId(id: ID): Promise<ID> {
  // Old browsers generated non-UUID record IDs. Give each a stable UUID for
  // the API without changing its local record or the links to it.
  const input = new TextEncoder().encode(`carvisio.guest-vehicle:${id}`);
  const digest = await crypto.subtle.digest("SHA-256", input);
  const bytes = new Uint8Array(digest, 0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

function recoverGuestVehicles() {
  if (useAuth.getState().status !== "guest" || useGarage.persist?.hasHydrated() === false) return;
  const { ownerId, vehicles } = useGarage.getState();
  if (ownerId !== null) return;

  for (const vehicle of vehicles) {
    if (!(Date.parse(vehicle.createdAt) < firstGuestSubmissions)) continue;
    if (uuid.test(vehicle.id)) {
      queueVehicle(vehicle, vehicle.id);
    } else {
      void legacySubmissionId(vehicle.id).then((id) => {
        const current = useGarage.getState().vehicles.find((v) => v.id === vehicle.id);
        if (current) queueVehicle(current, id);
      }).catch(() => {
        // Web Crypto can be unavailable outside a secure browser context.
      });
    }
  }
}

async function flush() {
  if (sending || !navigator.onLine) return;
  sending = true;
  try {
    for (const [id, submission] of pending) {
      try {
        if (!wasSubmitted(id)) {
          await api.submitGuestVehicle(submission);
          submitted.add(id);
          try {
            localStorage.setItem(submittedPrefix + id, "1");
          } catch {
            // The server also deduplicates by the stable submission ID.
          }
        }
      } catch (err) {
        const invalid = err instanceof ApiError && [400, 413, 422].includes(err.status);
        if (!invalid) break;
      }
      pending.delete(id);
      try {
        localStorage.removeItem(storagePrefix + id);
      } catch {
        // If removal failed, the server can accept the same submission again.
      }
    }
  } finally {
    sending = false;
  }
}

export function startGuestVehicleSync() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(storagePrefix)) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const id = key.slice(storagePrefix.length);
      try {
        const submission = JSON.parse(raw) as GuestVehicleSubmission;
        if (submission?.submissionId === id) pending.set(id, submission);
      } catch {
        // One damaged entry should not prevent the remaining submissions.
      }
    }
  } catch {
    // Browser storage is unavailable.
  }

  const onOnline = () => { void flush(); };
  const onVisible = () => {
    if (document.visibilityState === "visible") onOnline();
  };
  const unsubscribeAuth = useAuth.subscribe((state, previous) => {
    if (state.status !== previous.status) recoverGuestVehicles();
  });
  const unsubscribeHydration = useGarage.persist?.onFinishHydration(recoverGuestVehicles);
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onVisible);
  recoverGuestVehicles();
  onOnline();
  return () => {
    unsubscribeAuth();
    unsubscribeHydration?.();
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
