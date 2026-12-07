"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { pwa } from "@/lib/i18n/messages/pwa";
import { useLocale } from "@/lib/i18n/react";
import type { Locale } from "@/lib/i18n";
import type { PwaUpdateState } from "@/lib/pwa-update";
import BrandMark from "./brand-mark";
import { CheckCircleIcon, CloseIcon, RepeatIcon, WifiOffIcon } from "./icons";
import styles from "./pwa-update-notice.module.css";

type Props = {
  state: PwaUpdateState;
  pullDistance?: number;
  onUpdate: () => void;
  onDismiss: () => void;
};

// The pull gesture, its check and the "updated" confirmation share a small
// native-style indicator. Only messages that ask for a decision use the card.
const indicatorStatuses = new Set<PwaUpdateState["status"]>(["checking", "updated"]);
const cardStatuses = new Set<PwaUpdateState["status"]>(["ready", "deferred", "error"]);

export default function PwaUpdateNotice({ state, pullDistance = 0, onUpdate, onDismiss }: Props) {
  const text = pwa[useLocale()];
  const indicatorRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const pulling = pullDistance > 0 && state.status !== "updating";
  const indicatorVisible = pulling || indicatorStatuses.has(state.status);
  const cardVisible = !pulling && cardStatuses.has(state.status);

  // Each surface keeps its last content in place while CSS fades it out.
  const [indicatorState, setIndicatorState] = useState(state);
  const [cardState, setCardState] = useState(state);
  if (indicatorVisible && state !== indicatorState) setIndicatorState(state);
  if (cardVisible && state !== cardState) setCardState(state);

  const progress = Math.min(1, pullDistance / 72);
  const reveal = Math.min(1, pullDistance / 48);
  const armed = pulling && progress >= 1;
  const checking = !pulling && indicatorState.status === "checking";
  const updated = !pulling && indicatorState.status === "updated";
  const pullStyle = pulling ? {
    opacity: reveal,
    transform: `translateY(${(reveal - 1) * 20 + Math.max(0, pullDistance - 72) * 0.12}px) scale(${0.8 + reveal * 0.2})`,
    "--pwa-pull-progress": progress,
  } as CSSProperties : undefined;

  useEffect(() => {
    if (!indicatorVisible && !cardVisible) return;
    function positionNotice() {
      const header = Array.from(document.querySelectorAll("header"))
        .find((element) => element.getBoundingClientRect().height > 0);
      const bottom = `${Math.max(0, header?.getBoundingClientRect().bottom ?? 61)}px`;
      indicatorRef.current?.style.setProperty("--pwa-header-bottom", bottom);
      noticeRef.current?.style.setProperty("--pwa-header-bottom", bottom);
    }

    positionNotice();
    const observer = new ResizeObserver(positionNotice);
    observer.observe(document.documentElement);
    window.addEventListener("scroll", positionNotice, { passive: true });
    window.addEventListener("resize", positionNotice);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", positionNotice);
      window.removeEventListener("resize", positionNotice);
    };
  }, [indicatorVisible, cardVisible]);

  let title = text.ready;
  let description = text.readyHint;
  if (cardState.status === "deferred") {
    title = text.deferred;
    description = {
      form: text.deferredForm,
      data: text.deferredData,
      "other-tab": text.deferredOtherTab,
    }[cardState.reason];
  } else if (cardState.status === "error") {
    title = { offline: text.offline, data: text.dataFailed, failed: text.failed }[cardState.reason];
    description = { offline: text.offlineHint, data: text.dataFailedHint, failed: text.failedHint }[cardState.reason];
  }
  const canUpdate = cardState.status === "ready" || (cardState.status === "error" && cardState.reason !== "offline");

  const indicatorClass = [
    styles.indicator,
    indicatorVisible && styles.visible,
    pulling && styles.pulling,
    armed && styles.armed,
    checking && styles.spinning,
    updated && styles.done,
    // A cached check can finish in one frame; let the spinner register before it leaves.
    !indicatorVisible && indicatorState.status === "checking" && styles.settling,
  ].filter(Boolean).join(" ");

  return <>
    <div className={styles.indicatorTrack} aria-hidden={!indicatorVisible || pulling}>
      <div className={indicatorClass} style={pullStyle} ref={indicatorRef}
        role={pulling ? undefined : "status"} aria-live={pulling ? "off" : "polite"}>
        {updated ? <CheckCircleIcon className={styles.doneIcon} /> : (
          <svg className={styles.arc} viewBox="0 0 24 24" aria-hidden="true">
            <circle className={styles.arcTrack} cx="12" cy="12" r="8.5" />
            <circle className={styles.arcFill} cx="12" cy="12" r="8.5" pathLength={1} />
          </svg>
        )}
        <span className={styles.indicatorLabel}>
          <span>
            {indicatorState.status === "updated" ? <>
              <strong>{text.updated}</strong>
              <span className="numeric">{text.version(indicatorState.appVersion)}</span>
            </> : checking ? <span className="sr-only">{text.checking}</span> : null}
          </span>
        </span>
      </div>
    </div>

    <div className={`${styles.notice} ${cardVisible ? styles.visible : ""}`}
      ref={noticeRef} role="status" aria-live="polite" aria-hidden={!cardVisible} inert={!cardVisible}>
      {cardState.status === "error" && cardState.reason === "offline"
        ? <WifiOffIcon className={styles.noticeIcon} />
        : <RepeatIcon className={styles.noticeIcon} />}
      <div className={styles.copy}>
        <strong>{title}</strong>
        <p>{description}</p>
      </div>
      {canUpdate ? (
        <div className={styles.actions}>
          <button type="button" className={styles.later} onClick={onDismiss}>{text.later}</button>
          <button type="button" className={styles.update} onClick={onUpdate}>
            {cardState.status === "error" ? text.retry : text.update}
          </button>
        </div>
      ) : (
        <button type="button" className={styles.close} onClick={onDismiss} aria-label={text.close}>
          <CloseIcon />
        </button>
      )}
    </div>
  </>;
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
