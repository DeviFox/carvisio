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

export default function PwaUpdateNotice({ state, pullDistance = 0, onUpdate, onDismiss }: Props) {
  const text = pwa[useLocale()];
  const noticeRef = useRef<HTMLDivElement>(null);
  const [lastState, setLastState] = useState(state);
  const showingState = state.status !== "idle" && state.status !== "updating";
  const pulling = pullDistance > 0 && state.status !== "updating";
  // Keep the last message in place while CSS fades the notice out.
  if ((showingState || pulling) && state !== lastState) setLastState(state);
  const noticeState = showingState ? state : lastState;
  const visible = pulling || showingState;
  const pullPrompt = pulling || noticeState.status === "idle";
  const checking = noticeState.status === "checking";
  const success = noticeState.status === "updated";
  const progress = Math.min(1, pullDistance / 72);
  const reveal = Math.min(1, pullDistance / 56);
  const pullStyle = pulling ? {
    opacity: reveal,
    transform: `translateY(${(1 - reveal) * -16 + Math.max(0, pullDistance - 72) * 0.08}px) scale(${0.97 + reveal * 0.03})`,
    "--pwa-pull-progress": progress,
  } as CSSProperties : undefined;

  useEffect(() => {
    if (!visible) return;
    const notice = noticeRef.current;
    if (!notice) return;
    function positionNotice() {
      const header = Array.from(document.querySelectorAll("header"))
        .find((element) => element.getBoundingClientRect().height > 0);
      const bottom = header?.getBoundingClientRect().bottom ?? 61;
      notice?.style.setProperty("--pwa-header-bottom", `${Math.max(0, bottom)}px`);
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
  }, [visible]);

  let title = text.ready;
  let description = text.readyHint;
  if (noticeState.status === "deferred") {
    title = text.deferred;
    description = {
      form: text.deferredForm,
      data: text.deferredData,
      "other-tab": text.deferredOtherTab,
    }[noticeState.reason];
  } else if (noticeState.status === "error") {
    title = { offline: text.offline, data: text.dataFailed, failed: text.failed }[noticeState.reason];
    description = { offline: text.offlineHint, data: text.dataFailedHint, failed: text.failedHint }[noticeState.reason];
  }
  const canUpdate = noticeState.status === "ready" || (noticeState.status === "error" && noticeState.reason !== "offline");
  const noticeClass = [
    styles.notice,
    visible && styles.visible,
    pulling && styles.pulling,
    (checking || pullPrompt) && styles.checking,
    success && !pulling && styles.success,
    !visible && state.status === "idle" && checking && styles.settling,
  ].filter(Boolean).join(" ");

  return (
    <div className={noticeClass}
      style={pullStyle} ref={noticeRef} role={pulling ? undefined : "status"}
      aria-live={pulling ? "off" : "polite"} aria-hidden={!visible} inert={!visible}>
      {pullPrompt ? <>
        <RepeatIcon className={`${styles.noticeIcon} ${styles.pullIcon}`} />
        <div className={styles.copy}><strong>{progress >= 1 ? text.release : text.pull}</strong></div>
        <div className={styles.pullMeter} role="progressbar" aria-label={text.release} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}><span /></div>
      </> : checking ? <>
        <RepeatIcon className={`${styles.noticeIcon} ${styles.checkingIcon}`} />
        <div className={styles.copy}><strong>{text.checking}</strong></div>
        <div className={`${styles.pullMeter} ${styles.checkingMeter}`} aria-hidden="true"><span /></div>
      </> : success && noticeState.status === "updated" ? <>
        <CheckCircleIcon className={styles.successIcon} />
        <div className={styles.copy}>
          <strong>{text.updated}</strong>
          <p>{text.version(noticeState.appVersion)}</p>
        </div>
      </> : <>
        {noticeState.status === "error" && noticeState.reason === "offline"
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
              {noticeState.status === "error" ? text.retry : text.update}
            </button>
          </div>
        ) : (
          <button type="button" className={styles.close} onClick={onDismiss} aria-label={text.close}>
            <CloseIcon />
          </button>
        )}
      </>}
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
