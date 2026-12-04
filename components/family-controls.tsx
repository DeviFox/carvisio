"use client";

import { ScreenLink as Link } from "./screen-navigation";
import VehicleCardHealth from "./vehicle-card-health";
import VehicleCardOverview from "./vehicle-card-overview";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { api, type FamilyCard, type FamilyList, type FamilyVehicleCard } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { bodyTypeLabel, formatKm, summarizeVehicleHealth } from "@/lib/compute";
import { isCurrentFamilyUser, useFamilyText, useFamilyUserId } from "@/lib/family";
import { cacheFamilyList, familyAccessLost, familyConnectionFailed, savedFamilyList } from "@/lib/family-offline";
import { flushBeforeLogout, subscribeToGarageRefresh } from "@/lib/sync";
import { useHydrated } from "@/lib/use-hydrated";
import { useModal } from "@/lib/use-modal";
import { CloseIcon, UsersIcon } from "./icons";
import dialog from "./dialog.module.css";
import styles from "./family.module.css";
import garage from "@/app/page.module.css";

function useFamilyList() {
  const userId = useFamilyUserId();
  const [result, setResult] = useState<{ userId: string; data?: FamilyList }>();
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let loading = false;
    const load = () => {
      if (loading || !isCurrentFamilyUser(userId)) return;
      if (!navigator.onLine) {
        setResult({ userId, data: savedFamilyList(userId) });
        return;
      }
      loading = true;
      void api.family().then((data) => {
        if (!active || !isCurrentFamilyUser(userId)) return;
        setResult({ userId, data });
        cacheFamilyList(userId, data);
      }, (error: unknown) => {
        if (!active || !isCurrentFamilyUser(userId)) return;
        if (familyAccessLost(error)) {
          const empty = { vehicles: [] };
          setResult({ userId, data: empty });
          cacheFamilyList(userId, empty);
        } else if (familyConnectionFailed(error)) {
          setResult({ userId, data: savedFamilyList(userId) });
        } else {
          setResult({ userId, data: { vehicles: [] } });
        }
      }).finally(() => { loading = false; });
    };
    load();
    const unsubscribeRefresh = subscribeToGarageRefresh(load);
    return () => {
      active = false;
      unsubscribeRefresh();
    };
  }, [userId]);
  return userId && result?.userId === userId ? result.data : undefined;
}

function distinctModel(vehicle: Omit<FamilyCard, "id">) {
  const model = [vehicle.make, vehicle.model].filter(Boolean).join(" ");
  return model.toLowerCase() !== vehicle.name.trim().toLowerCase() ? model : null;
}

export function FamilyCarSummary({ vehicle }: { vehicle: Omit<FamilyCard, "id"> }) {
  const model = distinctModel(vehicle);
  return (
    <>
      <strong className={styles.carName}>{vehicle.name}</strong>
      {model && <span className={styles.model}>{model}</span>}
    </>
  );
}

export function FamilySection() {
  const list = useFamilyList();
  const text = useFamilyText();
  if (!list?.vehicles.length) return null;
  return (
    <section className={styles.section} aria-labelledby="family-vehicles">
      <h2 id="family-vehicles">{text.section}</h2>
      <div className={garage.grid}>
        {list.vehicles.map((vehicle) => (
          <SharedVehicleCard key={vehicle.id} vehicle={vehicle} />
        ))}
      </div>
    </section>
  );
}

function SharedVehicleCard({ vehicle }: { vehicle: FamilyVehicleCard }) {
  const details = [distinctModel(vehicle), vehicle.year, bodyTypeLabel(vehicle.bodyType)].filter(Boolean).join(" · ");
  const health = vehicle.healthInputs && summarizeVehicleHealth(vehicle, vehicle.healthInputs);

  return (
    <Link className={health ? garage.carCard : `${garage.carCard} ${styles.sharedCard}`} href={`/car/?family=${vehicle.id}`} data-press-feedback>
      <VehicleCardOverview bodyType={vehicle.bodyType}>
        <strong className={garage.carName}>{vehicle.name}</strong>
        {details && <span className={garage.carMeta}>{details}</span>}
        {vehicle.currentMileageKm !== undefined && (
          <span className={`${garage.carMileage} numeric mono`}>{formatKm(vehicle.currentMileageKm)}</span>
        )}
      </VehicleCardOverview>
      {health && <VehicleCardHealth health={health} />}
    </Link>
  );
}

export function FamilyDialog({ title, onClose, busy = false, children }: {
  title: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  const text = useFamilyText();
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const { dismiss, overlayClick, trapTab } = useModal(true, onClose, ref, {
    initialFocus: ref,
    confirmDismiss: () => !busy,
  });
  return (
    <div className={dialog.overlay} onClick={overlayClick}>
      <div className={`${dialog.dialog} ${dialog.narrow} ${styles.dialog}`} ref={ref} tabIndex={-1}
        role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={(event) => trapTab(event, ref.current)}>
        <div className={styles.header}>
          <h1 id={titleId} className={dialog.title}>{title}</h1>
          <button className={`${dialog.close} ${styles.close}`} type="button" onClick={dismiss} aria-label={text.close} disabled={busy}>
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function FamilyShare({ vehicleId, className }: { vehicleId: string; className: string }) {
  const hydrated = useHydrated();
  const signedIn = useAuth((s) => s.status === "user");
  const enabled = hydrated && signedIn &&
    document.cookie.split(";").some((value) => value.trim() === "family_preview=1");
  const [open, setOpen] = useState(false);
  const text = useFamilyText();
  const close = () => setOpen(false);
  if (!enabled) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}
        aria-label={text.share} title={text.share} aria-haspopup="dialog">
        <UsersIcon />
      </button>
      {open && <FamilyShareDialog vehicleId={vehicleId} close={close} />}
    </>
  );
}

function FamilyShareDialog({ vehicleId, close }: { vehicleId: string; close: () => void }) {
  const text = useFamilyText();
  const [status, setStatus] = useState<"checking" | "unshared" | "pending" | "shared" | "failed">("checking");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<"copied" | "failed">();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let current = true;
    void api.familyInviteStatus(vehicleId).then(
      ({ state, token }) => {
        if (!current) return;
        setStatus(state);
        setLink(token ? new URL(`/family/#${token}`, location.origin).href : "");
      },
      () => { if (current) setStatus("failed"); },
    );
    return () => { current = false; };
  }, [vehicleId, attempt]);

  async function create() {
    setBusy(true);
    setNotice(undefined);
    try {
      await flushBeforeLogout();
      const { token } = await api.createFamilyInvite(vehicleId);
      setLink(new URL(`/family/#${token}`, location.origin).href);
      setStatus("pending");
    } catch {
      setNotice("failed");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setNotice("copied");
    } catch {
      input.current?.focus();
      input.current?.select();
    }
  }

  async function revoke() {
    setBusy(true);
    setNotice(undefined);
    try {
      await api.revokeFamilyAccess(vehicleId);
      close();
    } catch {
      setNotice("failed");
      setBusy(false);
    }
  }

  const revoking = status === "shared" || confirming;
  const title = revoking ? text.revoke : status === "pending" ? text.pendingInvite : text.share;
  return (
    <FamilyDialog title={title} onClose={close} busy={busy}>
      {revoking ? (
        <>
          <p className={styles.description}>{text.revokeConfirm}</p>
          <div className={styles.actions}>
            <button type="button" className={dialog.ghostBtn} onClick={confirming ? () => setConfirming(false) : close} disabled={busy}>{text.cancel}</button>
            <button type="button" className={dialog.dangerBtn} onClick={revoke} disabled={busy}>{text.revoke}</button>
          </div>
        </>
      ) : status === "pending" && link ? (
        <>
          <p className={styles.description}>{text.linkDescription}</p>
          <input className={`${styles.link} ym-hide-content`} aria-label={text.copy} ref={input} readOnly value={link} onFocus={(e) => e.target.select()} />
          <div className={styles.actions}>
            <button type="button" className={dialog.ghostBtn} onClick={() => { setNotice(undefined); setConfirming(true); }}>{text.cancelInvite}</button>
            <button type="button" className={garage.primaryBtn} onClick={copy}>{text.copy}</button>
          </div>
        </>
      ) : status === "unshared" || status === "pending" ? (
        <>
          <p className={styles.description}>{status === "pending" ? text.replaceDescription : text.shareDescription}</p>
          <div className={styles.actions}>
            {status === "pending" && (
              <button type="button" className={dialog.ghostBtn} disabled={busy} onClick={() => { setNotice(undefined); setConfirming(true); }}>{text.cancelInvite}</button>
            )}
            <button type="button" className={garage.primaryBtn} onClick={create} disabled={busy}>
              {status === "pending" ? text.replaceInvite : text.create}
            </button>
          </div>
        </>
      ) : status === "checking" ? (
        <p className={styles.description} role="status">{text.checking}</p>
      ) : (
        <>
          <p className={dialog.error} role="alert">{text.failed}</p>
          <div className={styles.actions}>
            <button type="button" className={garage.primaryBtn} onClick={() => {
              setStatus("checking");
              setAttempt(attempt + 1);
            }}>{text.retry}</button>
          </div>
        </>
      )}
      {notice && <p className={notice === "failed" ? dialog.error : styles.description} role={notice === "failed" ? "alert" : "status"}>{text[notice]}</p>}
    </FamilyDialog>
  );
}
