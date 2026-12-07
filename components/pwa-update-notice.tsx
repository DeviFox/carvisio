"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { pwa } from "@/lib/i18n/messages/pwa";
import { useLocale } from "@/lib/i18n/react";
import type { Locale } from "@/lib/i18n";
import type { PwaUpdateState } from "@/lib/pwa-update";
import BrandMark from "./brand-mark";
import { AlertCircleIcon, CheckCircleIcon, CloseIcon, RepeatIcon, WifiOffIcon } from "./icons";
import styles from "./pwa-update-notice.module.css";

type Props = {
  state: PwaUpdateState;
  pullDistance?: number;
  onUpdate: () => void;
  onDismiss: () => void;
};

// One pill speaks for every update state. It is a 36px disc while the owner
// pulls and while the check runs, and widens to carry words and an action.
type Tone = "accent" | "muted" | "ok" | "danger";

export default function PwaUpdateNotice({ state, pullDistance = 0, onUpdate, onDismiss }: Props) {
  const text = pwa[useLocale()];
  const pillRef = useRef<HTMLDivElement>(null);
  const pulling = pullDistance > 0 && state.status !== "updating";
  const visible = pulling || state.status !== "idle";

  // Keep the last content in place while CSS fades the pill out.
  const [shown, setShown] = useState(state);
  if (visible && state !== shown) setShown(state);

  const progress = Math.min(1, pullDistance / 72);
  const reveal = Math.min(1, pullDistance / 48);
  const pullStyle = pulling ? {
    opacity: reveal,
    transform: `translateY(${(reveal - 1) * 20 + Math.max(0, pullDistance - 72) * 0.12}px) scale(${0.8 + reveal * 0.2})`,
    "--pwa-pull-progress": progress,
  } as CSSProperties : undefined;

  useEffect(() => {
    if (!visible) return;
    function positionPill() {
      const header = Array.from(document.querySelectorAll("header"))
        .find((element) => element.getBoundingClientRect().height > 0);
      // Wide screens have a quiet middle in the top bar: the pill sits in that
      // row, level with the brand. Narrower bars are full, so it goes under them.
      const row = header?.firstElementChild ?? header;
      let top = (header?.getBoundingClientRect().bottom ?? 61) + 12;
      if (row && window.matchMedia("(min-width: 1100px)").matches) {
        const { top: rowTop, height } = row.getBoundingClientRect();
        top = rowTop + height / 2 - 22;
      }
      pillRef.current?.style.setProperty("--pwa-top", `${Math.max(12, top)}px`);
    }

    positionPill();
    const observer = new ResizeObserver(positionPill);
    observer.observe(document.documentElement);
    window.addEventListener("scroll", positionPill, { passive: true });
    window.addEventListener("resize", positionPill);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", positionPill);
      window.removeEventListener("resize", positionPill);
    };
  }, [visible]);

  let icon: "arc" | "spin" | "refresh" | "check" | "alert" | "offline" = "refresh";
  let tone: Tone = "accent";
  let title = "";
  let hint: string | undefined;
  let action: string | undefined;
  let dismissible = true;
  if (pulling || shown.status === "idle") {
    icon = "arc";
    dismissible = false;
  } else if (shown.status === "checking") {
    icon = "spin";
    dismissible = false;
  } else if (shown.status === "updating") {
    icon = "spin";
    title = `${text.updating}…`;
    dismissible = false;
  } else if (shown.status === "updated") {
    icon = "check";
    tone = "ok";
    title = text.updated;
    hint = text.version(shown.appVersion);
    dismissible = false;
  } else if (shown.status === "ready") {
    title = text.ready;
    action = text.update;
  } else if (shown.status === "deferred") {
    tone = "muted";
    title = text.deferred;
    hint = { form: text.deferredForm, data: text.deferredData, "other-tab": text.deferredOtherTab }[shown.reason];
  } else if (shown.status === "error" && shown.reason === "offline") {
    icon = "offline";
    tone = "muted";
    title = text.offline;
    hint = text.offlineHint;
  } else if (shown.status === "error" && shown.reason === "data") {
    tone = "muted";
    title = text.dataFailed;
    hint = text.dataFailedHint;
    action = text.retry;
  } else {
    icon = "alert";
    tone = "danger";
    title = text.failed;
    action = text.retry;
  }
  const open = !!title;
  // "Updated" carries its version inline; reasons need their own line.
  const inlineHint = shown.status === "updated";

  const pillClass = [
    styles.pill,
    styles[tone],
    visible && styles.visible,
    open && styles.open,
    pulling && styles.pulling,
    pulling && progress >= 1 && styles.armed,
    icon === "spin" && styles.spinning,
    hint && !inlineHint && styles.twoLine,
    (action || dismissible) && styles.interactive,
    // A cached check can finish in one frame; let the spinner register before it leaves.
    !visible && shown.status === "checking" && styles.settling,
  ].filter(Boolean).join(" ");

  return (
    <div className={styles.track}>
      <div className={pillClass} style={pullStyle} ref={pillRef}
        role={pulling ? undefined : "status"} aria-live={pulling ? "off" : "polite"}
        aria-hidden={!visible || pulling} inert={!visible}>
        <span className={styles.iconSlot} key={icon === "spin" ? "arc" : icon}>
          {icon === "arc" || icon === "spin" ? (
            <svg className={styles.arc} viewBox="0 0 24 24" aria-hidden="true">
              <circle className={styles.arcTrack} cx="12" cy="12" r="8.5" />
              <circle className={styles.arcFill} cx="12" cy="12" r="8.5" pathLength={1} />
            </svg>
          ) : icon === "check" ? <CheckCircleIcon />
            : icon === "alert" ? <AlertCircleIcon />
            : icon === "offline" ? <WifiOffIcon />
            : <RepeatIcon />}
        </span>
        <div className={styles.reveal}>
          <div className={styles.revealInner}>
            <div className={styles.row}>
              {open ? (
                <div className={`${styles.copy} ${inlineHint ? styles.inline : ""}`}>
                  <strong>{title}</strong>
                  {hint && <span className={inlineHint ? "numeric" : undefined}>{hint}</span>}
                  {shown.status === "ready" && <span className="sr-only">{text.readyHint}</span>}
                  {shown.status === "error" && shown.reason === "failed" && <span className="sr-only">{text.failedHint}</span>}
                </div>
              ) : shown.status === "checking" ? <span className="sr-only">{text.checking}</span> : null}
              {action && (
                <button type="button" className={styles.action} onClick={onUpdate}>{action}</button>
              )}
              {open && dismissible && (
                <button type="button" className={styles.close} onClick={onDismiss}
                  aria-label={action === text.update ? text.later : text.close}>
                  <CloseIcon />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PwaUpdateSplash({ locale }: { locale: Locale }) {
  return (
    <div className={styles.screen} data-pwa-update-screen lang={locale} role="status" tabIndex={-1}
      aria-live="polite" aria-labelledby="carvisio-update-title">
      <div className={styles.screenContent}>
        <div className={styles.brand}><BrandMark /></div>
        <h1 className={styles.screenTitle} id="carvisio-update-title">
          <span className={styles.localeRu} lang="ru">{pwa.ru.updating}</span>
          <span className={styles.localeEn} lang="en">{pwa.en.updating}</span>
        </h1>
        <div className={styles.progress} role="progressbar" aria-labelledby="carvisio-update-title">
          <span />
        </div>
        <p className={styles.screenHint}>
          <span className={styles.localeRu} lang="ru">{pwa.ru.updatingHint}</span>
          <span className={styles.localeEn} lang="en">{pwa.en.updatingHint}</span>
        </p>
      </div>
    </div>
  );
}
