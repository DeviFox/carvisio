"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { ApiError, api, type PushPreferences } from "@/lib/api";
import { useAuth, USER_KEY } from "@/lib/auth";
import { push } from "@/lib/i18n/messages/push";
import { useLocale, useT } from "@/lib/i18n/react";
import { clearPushDevice, pushBinding, pushRegistration, pushSupport, savePushDevice, vapidKey } from "@/lib/push-device";
import { useModal } from "@/lib/use-modal";
import { AddToHomeIcon, BellIcon, ChevronDownIcon, CloseIcon, ShareIcon } from "./icons";
import { useScreenRouter } from "./screen-navigation";
import d from "./dialog.module.css";
import s from "./push-settings.module.css";

type Text = (typeof push)[keyof typeof push];
type DeviceState = { kind: "loading" | "install" | "unsupported" | "unavailable" | "error" | "signIn" }
  | { kind: "ready"; registration: ServiceWorkerRegistration; publicKey: string; installationId?: string };

export const resumePushSetupKey = "carvisio.push-setup.v1";

function useDevice(userId: string | undefined) {
  const locale = useLocale();
  const [device, setDevice] = useState<DeviceState>({ kind: "loading" });
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<keyof Text | null>(null);
  const [attempt, setAttempt] = useState(0);
  const refresh = () => setAttempt((n) => n + 1);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const support = pushSupport();
        if (support !== "supported") return setDevice({ kind: support });
        const { publicKey } = await api.pushConfig();
        if (!active) return;
        if (!publicKey) return setDevice({ kind: "unavailable" });
        if (!userId) return setDevice({ kind: "signIn" });

        const registration = await pushRegistration();
        const binding = pushBinding();
        const id = binding?.userId === userId ? binding.installationId : undefined;
        const subscription = id && await registration.pushManager.getSubscription();
        const installationId = id && (await api.pushStatus(id)).active ? id : undefined;
        if (active && id && !installationId) await clearPushDevice(userId).catch(() => undefined);
        if (active) {
          setPermission(Notification.permission);
          setDevice({ kind: "ready", registration, publicKey, installationId: subscription ? installationId : undefined });
        }
      } catch {
        if (active) setDevice({ kind: "error" });
      }
    }
    void load();
    return () => { active = false; };
  }, [attempt, userId]);

  useEffect(() => {
    if (device.kind !== "ready") return;
    function onReturn() {
      setPermission(Notification.permission);
    }
    window.addEventListener("focus", onReturn);
    return () => window.removeEventListener("focus", onReturn);
  }, [device.kind]);

  async function enable() {
    if (busy || device.kind !== "ready" || !userId) return false;
    const current = () => {
      try {
        return useAuth.getState().user?.id === userId && JSON.parse(localStorage.getItem(USER_KEY) ?? "null")?.id === userId;
      } catch { return false; }
    };
    setBusy(true);
    setMessage(null);
    try {
      // subscribe() is called directly from the click so Safari can present
      // the system prompt during the user gesture.
      const subscription = await device.registration.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: vapidKey(device.publicKey),
      });
      const installationId = await savePushDevice(userId, subscription, locale, current);
      setDevice({ ...device, installationId });
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) setMessage("unsupported");
      else if (!(error instanceof DOMException && error.name === "NotAllowedError")) setMessage("actionError");
      return false;
    } finally {
      setPermission(Notification.permission);
      setBusy(false);
    }
  }

  async function disable() {
    if (busy || device.kind !== "ready" || !device.installationId || !userId) return;
    setBusy(true);
    setMessage(null);
    try {
      await api.removePushDevice(device.installationId);
      // Revocation on the server is authoritative, even if the browser
      // already disposed of its local registration or storage.
      await clearPushDevice(userId).catch(() => undefined);
      setDevice({ ...device, installationId: undefined });
    } catch { setMessage("actionError"); }
    finally { setBusy(false); }
  }

  async function test() {
    if (busy || device.kind !== "ready" || !device.installationId) return;
    setBusy(true);
    setMessage(null);
    try {
      await api.sendTestPush(device.installationId);
      setMessage("testSent");
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 410)) {
        if (userId) await clearPushDevice(userId).catch(() => undefined);
        setDevice({ ...device, installationId: undefined });
        setMessage("expired");
      } else setMessage(error instanceof ApiError && error.status === 429 ? "limited" : "actionError");
    } finally { setBusy(false); }
  }

  return { device, permission, busy, message, enable, disable, test, refresh };
}

function InstallGuide({ text, compact = false }: { text: Text; compact?: boolean }) {
  const headingId = useId();
  return <>
    <section className={compact ? s.inlineGuide : s.installCard} aria-labelledby={compact ? undefined : headingId} aria-label={compact ? text.install : undefined}>
      {!compact && <>
        <div className={s.bell}><BellIcon width={32} height={32} /></div>
        <h3 className={s.installHeading} id={headingId}>{text.offer}</h3>
        <p className={s.installIntro}>{text.installHint}</p>
      </>}
      <ol className={s.installSteps} aria-label={text.install}>
        <li>
          <span className={s.installIcon}><ShareIcon /></span>
          <span>{text.installShare}</span>
        </li>
        <li>
          <span className={s.installIcon}><AddToHomeIcon /></span>
          <span>{text.installHome}</span>
        </li>
        <li>
          <Image className={s.installAppIcon} src="/pwa/icon-512.png" width={40} height={40} alt="" unoptimized />
          <span>{text.installOpen}</span>
        </li>
      </ol>
    </section>
    <p className={s.installFooter}>{text.installFooter}</p>
  </>;
}

function useGoToSignIn() {
  const router = useScreenRouter();
  return () => {
    try { sessionStorage.setItem(resumePushSetupKey, "1"); } catch {}
    router.push("/login/");
  };
}

function Switch({ label, description, checked, disabled, onChange }: {
  label: string;
  description?: string;
  /** Undefined while the value is loading: the row keeps its place, the control waits. */
  checked: boolean | undefined;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const labelId = useId();
  const descriptionId = useId();
  return (
    <label className={s.choice}>
      <span className={s.choiceText}>
        <span id={labelId}>{label}</span>
        {description && <span className={s.hint} id={descriptionId}>{description}</span>}
      </span>
      {checked === undefined ? <span className={s.switchPending} aria-hidden="true" /> : (
        <input className={s.switch} type="checkbox" role="switch" checked={checked} disabled={disabled}
          aria-labelledby={labelId} aria-describedby={description ? descriptionId : undefined}
          onChange={(event) => onChange(event.target.checked)} />
      )}
    </label>
  );
}

function DeviceActions({ text, state, offer, onEnabled }: {
  text: Text; state: ReturnType<typeof useDevice>; offer?: boolean; onEnabled?: () => void;
}) {
  const signIn = useGoToSignIn();
  const { device, permission, busy, message } = state;
  if (device.kind === "install") return <>
    <h3 className={s.statusHeading}><BellIcon width={20} height={20} />{text.off}</h3>
    <p className={s.hint}>{text.reminderBenefit}</p>
    <p className={s.hint}>{text.installHint}</p>
    <details className={s.installDisclosure}>
      <summary>{text.setup}<ChevronDownIcon width={18} height={18} /></summary>
      <InstallGuide text={text} compact />
    </details>
  </>;
  if (device.kind === "signIn") return <>
    <p className={d.subtitle}>{text.signInHint}</p>
    <button className={d.primary} type="button" onClick={signIn}>{text.signIn}</button>
  </>;
  if (device.kind === "error") return <>
    <p className={d.subtitle} role="status">{text.backendError}</p>
    <button className={d.ghostBtn} type="button" onClick={state.refresh}>{text.retry}</button>
  </>;
  if (device.kind === "loading" && !offer) {
    return <Switch label={text.device} description={text.loading} checked={undefined} disabled onChange={() => undefined} />;
  }
  if (device.kind !== "ready") return <p className={d.subtitle} role="status">{text[device.kind]}</p>;
  const enabled = !!device.installationId;
  return <>
    {!offer && <Switch label={text.device}
      description={permission === "denied" ? text.blockedStatus : enabled ? text.on : text.off}
      checked={enabled} disabled={busy || (!enabled && permission === "denied")}
      onChange={(checked) => { void (checked ? state.enable() : state.disable()); }} />}
    {permission === "denied" && <p className={d.subtitle}>{text.blocked}</p>}
    {enabled ? <>
      {permission !== "denied" && <button className={offer ? d.ghostBtn : s.test} type="button" disabled={busy} onClick={state.test}>{text.test}</button>}
      {offer && <button className={s.secondary} type="button" disabled={busy} onClick={state.disable}>{text.disable}</button>}
    </> : offer && permission !== "denied" && (
      <button className={d.primary} type="button" disabled={busy} onClick={() => {
        void state.enable().then((success) => { if (success) onEnabled?.(); });
      }}>{busy ? text.saving : text.enable}</button>
    )}
    {message && <p className={d.subtitle} role="status">{String(text[message])}</p>}
  </>;
}

function Preferences({ userId, text, needsConnection }: { userId: string; text: Text; needsConnection: boolean }) {
  const [prefs, setPrefs] = useState<PushPreferences>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void api.pushPreferences().then(
      (value) => { if (active) setPrefs(value); },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [attempt, userId]);

  async function change(patch: Partial<PushPreferences>) {
    if (!prefs || busy || useAuth.getState().user?.id !== userId) return;
    const previous = prefs;
    setError(false);
    setBusy(true);
    setPrefs({ ...prefs, ...patch });
    try { setPrefs(await api.savePushPreferences(userId, { ...previous, ...patch })); }
    catch { setPrefs(previous); setError(true); }
    finally { setBusy(false); }
  }

  if (!prefs && error) return (
    <div className={s.loadError}>
      <p className={d.subtitle} role="status">{text.backendError}</p>
      <button className={d.ghostBtn} type="button" onClick={() => { setError(false); setAttempt((n) => n + 1); }}>{text.retry}</button>
    </div>
  );

  return <>
    <section className={s.topics} aria-label={text.topics} aria-busy={busy || !prefs}>
      <h3 className={s.groupHeading}>{text.topics}</h3>
      {needsConnection && <p className={`${s.hint} ${s.topicsHint}`}>{text.topicsHint}</p>}
      {(["replacement", "plans", "mileage"] as const).map((topic) => (
        <div key={topic}>
          <Switch label={text[topic]} checked={prefs?.[topic]} disabled={busy}
            onChange={(checked) => { void change({ [topic]: checked }); }} />
          {topic === "mileage" && prefs?.mileage && <label className={s.period}>
            <span>{text.mileageDays}</span>
            <select className={d.select} value={prefs.mileageDays} disabled={busy}
              onChange={(e) => { void change({ mileageDays: Number(e.target.value) }); }}>
              {[7, 14, 30].map((days) => <option value={days} key={days}>{text.days(days)}</option>)}
            </select>
          </label>}
        </div>
      ))}
    </section>
    <section className={s.family} aria-label={text.family} aria-busy={busy || !prefs}>
      <Switch label={text.family} description={text.familyHint} checked={prefs?.family} disabled={busy}
        onChange={(checked) => { void change({ family: checked }); }} />
    </section>
    {error && <p className={d.subtitle} role="alert">{text.saveError}</p>}
  </>;
}

export default function PushSettings({ onClose, offer = false }: { onClose: () => void; offer?: boolean }) {
  const userId = useAuth((state) => state.user?.id);
  return <PushSettingsPanel key={userId} userId={userId} onClose={onClose} offer={offer} />;
}

function PushSettingsPanel({ onClose, offer, userId }: { onClose: () => void; offer: boolean; userId?: string }) {
  const text = push[useLocale()];
  const t = useT();
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const state = useDevice(userId);
  const kind = state.device.kind;
  const installOffer = offer && kind === "install";
  const needsConnection = kind === "install" || kind === "unsupported"
    || (kind === "ready" && (!state.device.installationId || state.permission === "denied"));
  const hidden = offer && (kind === "loading" || kind === "unsupported" || kind === "unavailable" || kind === "error"
    || (kind === "ready" && !!state.device.installationId));
  const { overlayClick, trapTab, dismiss } = useModal(!hidden, onClose, ref);
  if (hidden) return null;

  return createPortal(
    <div className={`${d.overlay} ${offer ? s.offerOverlay : ""} ${installOffer ? s.installOverlay : ""}`}
      role="presentation" onClick={overlayClick}>
      <div className={`${d.dialog} ${d.narrow} ${offer && !installOffer ? s.offer : s.settings} ${installOffer ? s.installDialog : ""}`} ref={ref} role="dialog"
        aria-modal="true" aria-labelledby={titleId} onKeyDown={(e) => trapTab(e, ref.current)}>
        {offer && !installOffer ? <>
          <div className={s.bell}><BellIcon width={32} height={32} /></div>
          <h2 className={d.title} id={titleId}>{text.offer}</h2>
          <p className={s.offerBody}>{text.offerHint}</p>
          <DeviceActions state={state} text={text} offer onEnabled={onClose} />
          <button className={s.secondary} type="button" onClick={dismiss}>{text.later}</button>
        </> : <>
          <header className={d.header}>
            <h2 className={d.title} id={titleId}>{text.settings}</h2>
            <button type="button" className={d.close} aria-label={t.common.close} onClick={dismiss}><CloseIcon /></button>
          </header>
          {installOffer ? <InstallGuide text={text} /> : <>
            <section className={s.device} aria-label={text.device} aria-busy={state.busy}>
              {kind !== "ready" && kind !== "install" && kind !== "loading" && <h3 className={s.groupHeading}>{text.device}</h3>}
              <DeviceActions state={state} text={text} />
            </section>
            {userId && <Preferences userId={userId} text={text} needsConnection={needsConnection} />}
          </>}
        </>}
      </div>
    </div>, document.body,
  );
}
