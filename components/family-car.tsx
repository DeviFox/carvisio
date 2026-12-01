"use client";

import { ScreenLink as Link } from "./screen-navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError, type FamilyView, type GarageChanges, type GarageCollection, type GarageSnapshot } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useFamilyText } from "@/lib/family";
import { createFamilyGarage, FamilyGarageContext } from "@/lib/store";
import GarageLoader from "./garage-loader";
import styles from "./family.module.css";
import garage from "@/app/page.module.css";

const collections: GarageCollection[] = [
  "vehicles", "systems", "components", "installedParts", "events", "mileageHistory", "inspections", "reminders",
];

function changesBetween(before: GarageSnapshot, after: GarageSnapshot): GarageChanges | undefined {
  const changes: GarageChanges = { upsert: {}, delete: {} };
  for (const collection of collections) {
    const previous = new Map(before[collection].map((record) => [record.id, record]));
    const upserts = after[collection].filter((record) => {
      const changed = previous.get(record.id) !== record;
      previous.delete(record.id);
      return changed;
    });
    if (upserts.length) Object.assign(changes.upsert, { [collection]: upserts });
    if (previous.size) changes.delete[collection] = [...previous.keys()];
  }
  if (Object.keys(changes.upsert).length || Object.keys(changes.delete).length) return changes;
}

export default function FamilyCar({ accessId, children }: { accessId: string; children: (vehicleId: string) => ReactNode }) {
  const status = useAuth((s) => s.status);
  const userId = useAuth((s) => s.user?.id);
  if (status === "unknown") return <GarageLoader />;
  if (status !== "user" || !userId) return <Unavailable />;
  return <LoadFamilyCar key={userId + ":" + accessId} accessId={accessId} userId={userId}>{children}</LoadFamilyCar>;
}

function Unavailable({ retry }: { retry?: () => void }) {
  const text = useFamilyText();
  return (
    <main className={styles.center}>
      <p role="alert">{retry ? text.failed : text.unavailable}</p>
      {retry && <button type="button" className={styles.action} onClick={retry}>{text.retry}</button>}
      <Link href="/" className={garage.primaryBtn}>{text.garage}</Link>
    </main>
  );
}

function LoadFamilyCar({ accessId, userId, children }: {
  accessId: string;
  userId: string;
  children: (vehicleId: string) => ReactNode;
}) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ attempt: number; view?: FamilyView; retry?: boolean }>();
  useEffect(() => {
    let active = true;
    void api.familyVehicle(accessId).then(
      (view) => { if (active) setLoaded({ attempt, view }); },
      (error: unknown) => {
        const missing = error instanceof ApiError && [401, 403, 404].includes(error.status);
        if (active) setLoaded({ attempt, retry: !missing });
      },
    );
    return () => { active = false; };
  }, [accessId, attempt]);

  if (!loaded || loaded.attempt !== attempt) return <GarageLoader />;
  if (!loaded.view?.garage.vehicles[0]) return <Unavailable retry={loaded.retry ? () => setAttempt(attempt + 1) : undefined} />;
  return (
    <FamilyEditor accessId={accessId} userId={userId} initial={loaded.view}>
      {children(loaded.view.garage.vehicles[0].id)}
    </FamilyEditor>
  );
}

type SaveStatus = "saving" | "failed" | "conflict" | "unavailable" | "saved";

function FamilyEditor({ accessId, userId, initial, children }: {
  accessId: string;
  userId: string;
  initial: FamilyView;
  children: ReactNode;
}) {
  const [store] = useState(() => createFamilyGarage(initial.garage));
  const [status, setStatus] = useState<SaveStatus>("saved");
  const actions = useRef<{ retry: () => void; reload: () => void } | null>(null);
  const text = useFamilyText();

  useEffect(() => {
    const session = { version: initial.version, saved: store.getState() };
    let mounted = true;
    let saving = false;
    let updatingStore = false;
    let failed = false;
    let refreshing = false;
    const sameUser = () => useAuth.getState().user?.id === userId;
    const publish = (value: SaveStatus) => { if (mounted) setStatus(value); };
    const hasChanges = () => !!changesBetween(session.saved, store.getState());

    function applyView(view: FamilyView) {
      updatingStore = true;
      store.setState(view.garage);
      session.saved = store.getState();
      session.version = view.version;
      updatingStore = false;
    }

    async function flush() {
      if (saving || refreshing || failed || !sameUser()) return;
      saving = true;
      try {
        while (sameUser()) {
          const sent = store.getState();
          const changes = changesBetween(session.saved, sent);
          if (!changes) break;
          publish("saving");
          const result = await api.applyFamilyChanges(accessId, session.version, changes);
          if (!sameUser()) return;
          session.version = result.version;
          session.saved = sent;
          if (!hasChanges()) applyView(result);
        }
        publish("saved");
      } catch (error) {
        failed = true;
        const code = error instanceof ApiError ? error.status : 0;
        publish([401, 403, 404].includes(code) ? "unavailable" : code === 409 ? "conflict" : "failed");
      } finally {
        saving = false;
      }
    }

    async function reload(discard = false) {
      if (saving || refreshing || !sameUser() || (!discard && hasChanges())) return;
      refreshing = true;
      try {
        const view = await api.familyVehicle(accessId);
        if (!mounted || !sameUser()) return;
        if (!discard && hasChanges()) return;
        if (discard || view.version !== session.version) applyView(view);
        failed = false;
        publish("saved");
      } catch (error) {
        if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
          failed = true;
          publish("unavailable");
        } else if (discard) {
          publish("conflict");
        }
      } finally {
        refreshing = false;
        if (mounted && !failed && hasChanges()) void flush();
      }
    }

    actions.current = {
      retry: () => {
        failed = false;
        void flush();
      },
      reload: () => { void reload(true); },
    };
    const unsubscribe = store.subscribe(() => {
      if (!updatingStore) queueMicrotask(flush);
    });
    const visible = () => { if (document.visibilityState === "visible") void reload(); };
    const online = () => { if (!failed) void flush(); };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasChanges()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", online);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      mounted = false;
      actions.current = null;
      unsubscribe();
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", online);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [accessId, initial, store, userId]);

  if (status === "unavailable") return <Unavailable />;
  return (
    <FamilyGarageContext.Provider value={store}>
      {status !== "saved" && (
        <div className={styles.status} role={status === "saving" ? "status" : "alert"}>
          {status === "saving" ? text.saving : status === "conflict" ? text.conflict : text.saveFailed}
          {status === "failed" && <button type="button" className={styles.action} onClick={() => actions.current?.retry()}>{text.retry}</button>}
          {(status === "failed" || status === "conflict") && (
            <button type="button" className={styles.action} onClick={() => {
              if (window.confirm(text.discardConfirm)) actions.current?.reload();
            }}>{text.discard}</button>
          )}
        </div>
      )}
      {children}
    </FamilyGarageContext.Provider>
  );
}
