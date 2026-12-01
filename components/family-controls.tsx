"use client";

import Image from "next/image";
import { ScreenLink as Link } from "./screen-navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { api, type FamilyCard, type FamilyList, type FamilyVehicleCard } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { bodyTypeLabel, formatKm } from "@/lib/compute";
import { useFamilyText } from "@/lib/family";
import { VEHICLE_IMAGES } from "@/lib/iso/vehicle-images";
import { flushBeforeLogout } from "@/lib/sync";
import { useHydrated } from "@/lib/use-hydrated";
import { useModal } from "@/lib/use-modal";
import { ArrowRightIcon, CloseIcon, UsersIcon } from "./icons";
import dialog from "./dialog.module.css";
import styles from "./family.module.css";
import garage from "@/app/page.module.css";

function useFamilyList() {
  const userId = useAuth((s) => s.status === "user" ? s.user?.id : undefined);
  const [result, setResult] = useState<{ userId: string; data: FamilyList }>();
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let generation = 0;
    const load = () => {
      const request = ++generation;
      void api.family().then(
        (data) => { if (active && request === generation) setResult({ userId, data }); },
        () => { if (active && request === generation) setResult(undefined); },
      );
    };
    const visible = () => { if (document.visibilityState === "visible") load(); };
    load();
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", visible);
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
          <SharedVehicleCard key={vehicle.id} vehicle={vehicle} openLabel={text.openLog} />
        ))}
      </div>
    </section>
  );
}

function SharedVehicleCard({ vehicle, openLabel }: { vehicle: FamilyVehicleCard; openLabel: string }) {
  const details = [distinctModel(vehicle), vehicle.year, bodyTypeLabel(vehicle.bodyType)].filter(Boolean).join(" · ");
  const image = VEHICLE_IMAGES[vehicle.bodyType ?? "other"] ?? VEHICLE_IMAGES.other;

  return (
    <Link className={garage.carCard} href={`/car/?family=${vehicle.id}`}>
      <div className={styles.cardOverview}>
        <div className={garage.carCardMain}>
          <strong className={`${garage.carName} ${styles.sharedName}`}>{vehicle.name}</strong>
          {details && <span className={`${garage.carMeta} ${styles.sharedName}`}>{details}</span>}
          {vehicle.currentMileageKm !== undefined && (
            <span className={`${garage.carMileage} numeric mono`}>{formatKm(vehicle.currentMileageKm)}</span>
          )}
        </div>
        <Image className={styles.cardIllustration} src={image} alt="" width={1536} height={1024} unoptimized />
      </div>
      <div className={`${garage.carCardFooter} ${styles.cardAction}`}>
        {openLabel}
        <ArrowRightIcon width={16} height={16} />
      </div>
    </Link>
  );
}

export function FamilyDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const text = useFamilyText();
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const { close, overlayClick, trapTab } = useModal(true, onClose, ref, { initialFocus: ref });
  return (
    <div className={dialog.overlay} onClick={overlayClick}>
      <div className={`${dialog.dialog} ${dialog.narrow} ${styles.dialog}`} ref={ref} tabIndex={-1}
        role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={(event) => trapTab(event, ref.current)}>
        <div className={styles.header}>
          <h1 id={titleId} className={dialog.title}>{title}</h1>
          <button className={`${dialog.close} ${styles.close}`} type="button" onClick={close} aria-label={text.close}>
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
    <FamilyDialog title={title} onClose={() => { if (!busy) close(); }}>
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
