"use client";

import { ScreenLink as Link } from "./screen-navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError, type FamilyView, type GarageChanges, type GarageCollection, type GarageSnapshot } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { confirmAction } from "@/lib/confirmation";
import { isCurrentFamilyUser, useFamilyText, useFamilyUserId } from "@/lib/family";
import { cacheFamilyView, familyAccessLost, familyConnectionFailed, forgetFamilyCar, savedFamilyView } from "@/lib/family-offline";
import { createScopedGarage, GarageStoreContext } from "@/lib/store";
import { subscribeToGarageRefresh } from "@/lib/sync";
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

type CarContent = (vehicleId: string, offline: boolean) => ReactNode;

export default function FamilyCar({ accessId, children }: { accessId: string; children: CarContent }) {
  const status = useAuth((s) => s.status);
  const userId = useFamilyUserId();
  if (status === "unknown") return <GarageLoader />;
  if (status !== "user" || !userId) return <Unavailable />;
  return <LoadFamilyCar key={userId + ":" + accessId} accessId={accessId} userId={userId}>{children}</LoadFamilyCar>;
}

function Unavailable({ retry, offline }: { retry?: () => void; offline?: boolean }) {
  const text = useFamilyText();
  return (
    <main className={styles.center}>
      <p role="alert">{offline ? text.offlineUnavailable : retry ? text.failed : text.unavailable}</p>
      {retry && <button type="button" className={styles.action} onClick={retry}>{text.retry}</button>}
      <Link href="/" className={garage.primaryBtn}>{text.garage}</Link>
    </main>
  );
}

function LoadFamilyCar({ accessId, userId, children }: {
  accessId: string;
  userId: string;
  children: CarContent;
}) {
  const [loaded, setLoaded] = useState<{ view?: FamilyView; retry?: boolean; offline?: boolean }>();
  const retryLoad = useRef<(() => void) | null>(null);
  const hasView = !!loaded?.view?.garage.vehicles[0];
  useEffect(() => {
    if (hasView) return;
    let active = true;
    let loading = false;
    function load() {
      if (loading || !isCurrentFamilyUser(userId)) return;
      if (!navigator.onLine) {
        setLoaded({ retry: true, offline: true, view: savedFamilyView(userId, accessId) });
        return;
      }
      loading = true;
      void api.familyVehicle(accessId).then(
        (view) => {
          if (!active || !isCurrentFamilyUser(userId)) return;
          cacheFamilyView(userId, accessId, view);
          setLoaded({ view, offline: !navigator.onLine });
        },
        (error: unknown) => {
          if (!active || !isCurrentFamilyUser(userId)) return;
          const missing = familyAccessLost(error);
          if (missing) forgetFamilyCar(userId, accessId);
          const offline = familyConnectionFailed(error);
          setLoaded({ retry: !missing, offline, view: offline ? savedFamilyView(userId, accessId) : undefined });
        },
      ).finally(() => { loading = false; });
    }

    retryLoad.current = load;
    const unsubscribeRefresh = subscribeToGarageRefresh(load);
    load();
    return () => {
      active = false;
      retryLoad.current = null;
      unsubscribeRefresh();
    };
  }, [accessId, hasView, userId]);

  if (!loaded) return <GarageLoader />;
  if (!loaded.view?.garage.vehicles[0]) return <Unavailable offline={loaded.offline} retry={loaded.retry ? () => retryLoad.current?.() : undefined} />;
  return (
    <FamilyEditor accessId={accessId} userId={userId} initial={loaded.view} initialOffline={!!loaded.offline}>
      {children}
    </FamilyEditor>
  );
}

type SaveStatus = "saving" | "failed" | "conflict" | "unavailable" | "saved";

function FamilyEditor({ accessId, userId, initial, initialOffline, children }: {
  accessId: string;
  userId: string;
  initial: FamilyView;
  initialOffline: boolean;
  children: CarContent;
}) {
  const [store] = useState(() => createScopedGarage(initial.garage));
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [offline, setOffline] = useState(initialOffline);
  const actions = useRef<{ retry: () => void; reload: () => void } | null>(null);
  const text = useFamilyText();

  useEffect(() => {
    const session = { version: initial.version, saved: store.getState() };
    let mounted = true;
    let saving = false;
    let updatingStore = false;
    let failed = false;
    let refreshing = false;
    let accessChecked = !initialOffline;
    const sameUser = () => isCurrentFamilyUser(userId);
    const publish = (value: SaveStatus) => {
      if (!mounted) return;
      setStatus(value);
      if (value === "saved") window.dispatchEvent(new Event("carvisio:update-safety-changed"));
    };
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
      if (!navigator.onLine || !accessChecked) {
        if (hasChanges()) { failed = true; publish("failed"); }
        return;
      }
      saving = true;
      try {
        while (sameUser() && navigator.onLine && accessChecked) {
          const sent = store.getState();
          const changes = changesBetween(session.saved, sent);
          if (!changes) break;
          publish("saving");
          const result = await api.applyFamilyChanges(accessId, session.version, changes);
          if (!sameUser()) return;
          session.version = result.version;
          session.saved = sent;
          if (!hasChanges()) applyView(result);
          cacheFamilyView(userId, accessId, result);
        }
        publish("saved");
      } catch (error) {
        failed = true;
        const code = error instanceof ApiError ? error.status : 0;
        if (familyAccessLost(error)) forgetFamilyCar(userId, accessId);
        if (familyConnectionFailed(error)) offlineView();
        publish([401, 403, 404].includes(code) ? "unavailable" : code === 409 ? "conflict" : "failed");
      } finally {
        saving = false;
      }
    }

    async function reload(discard = false) {
      if (saving || refreshing || !sameUser() || !navigator.onLine || (!discard && accessChecked && hasChanges())) return;
      refreshing = true;
      try {
        const view = await api.familyVehicle(accessId);
        if (!mounted || !sameUser()) return;
        cacheFamilyView(userId, accessId, view);
        if (!navigator.onLine) {
          offlineView();
          return;
        }
        const wasOffline = !accessChecked;
        accessChecked = true;
        setOffline(false);
        if (!discard && hasChanges()) {
          if (wasOffline) {
            failed = true;
            publish(view.version !== session.version ? "conflict" : "failed");
          }
          return;
        }
        if (discard || view.version !== session.version) applyView(view);
        failed = false;
        publish("saved");
      } catch (error) {
        if (!mounted || !sameUser()) return;
        if (familyAccessLost(error)) {
          failed = true;
          forgetFamilyCar(userId, accessId);
          publish("unavailable");
        } else if (discard) {
          publish("conflict");
        } else if (familyConnectionFailed(error)) {
          offlineView();
        }
      } finally {
        refreshing = false;
        if (mounted && !failed && hasChanges()) void flush();
      }
    }

    actions.current = {
      retry: () => {
        failed = false;
        if (accessChecked) void flush();
        else void reload();
      },
      reload: () => { void reload(true); },
    };
    const unsubscribe = store.subscribe(() => {
      if (!updatingStore) queueMicrotask(flush);
    });
    function offlineView() {
      accessChecked = false;
      if (mounted) setOffline(true);
    }
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasChanges()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const beforeAppUpdate = (event: Event) => {
      if (hasChanges()) event.preventDefault();
    };
    const unsubscribeRefresh = subscribeToGarageRefresh(() => { void reload(); });
    window.addEventListener("offline", offlineView);
    if (initialOffline && navigator.onLine) void reload();
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("carvisio:before-app-update", beforeAppUpdate);
    return () => {
      mounted = false;
      actions.current = null;
      unsubscribe();
      unsubscribeRefresh();
      window.removeEventListener("offline", offlineView);
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("carvisio:before-app-update", beforeAppUpdate);
    };
  }, [accessId, initial, initialOffline, store, userId]);

  if (status === "unavailable") return <Unavailable />;
  return (
    <GarageStoreContext.Provider value={store}>
      {status !== "saved" && (
        <div className={styles.status} role={status === "saving" ? "status" : "alert"}>
          {status === "saving" ? text.saving : status === "conflict" ? text.conflict : text.saveFailed}
          {status === "failed" && <button type="button" className={styles.action} onClick={() => actions.current?.retry()}>{text.retry}</button>}
          {(status === "failed" || status === "conflict") && (
            <button type="button" className={styles.action} onClick={async () => {
              if (await confirmAction(text.discardConfirm, text.discard)) actions.current?.reload();
            }}>{text.discard}</button>
          )}
        </div>
      )}
      {children(initial.garage.vehicles[0].id, offline)}
    </GarageStoreContext.Provider>
  );
}
