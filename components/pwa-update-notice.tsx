"use client";

import { useEffect, useRef } from "react";
import { pwa } from "@/lib/i18n/messages/pwa";
import { useLocale } from "@/lib/i18n/react";
import type { Locale } from "@/lib/i18n";
import type { PwaUpdateState } from "@/lib/pwa-update";
import BrandMark from "./brand-mark";
import { CheckCircleIcon, CloseIcon, RepeatIcon, WifiOffIcon } from "./icons";
import styles from "./pwa-update-notice.module.css";

type Props = {
  state: PwaUpdateState;
  onUpdate: () => void;
  onDismiss: () => void;
};

export default function PwaUpdateNotice({ state, onUpdate, onDismiss }: Props) {
  const text = pwa[useLocale()];
  const noticeRef = useRef<HTMLDivElement>(null);
  const visible = state.status !== "idle" && state.status !== "updating";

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

  if (!visible) return null;

  if (state.status === "checking") return (
    <div className={`${styles.notice} ${styles.checking}`} ref={noticeRef} role="status" aria-live="polite">
      <RepeatIcon className={`${styles.noticeIcon} ${styles.checkingIcon}`} />
      <div className={styles.copy}><strong>{text.checking}</strong></div>
    </div>
  );

  if (state.status === "updated") return (
    <div className={`${styles.notice} ${styles.success}`} ref={noticeRef} role="status" aria-live="polite">
      <CheckCircleIcon className={styles.successIcon} />
      <div className={styles.copy}>
        <strong>{text.updated}</strong>
        <p>{text.version(state.appVersion)}</p>
      </div>
    </div>
  );

  let title = text.ready;
  let description = text.readyHint;
  if (state.status === "deferred") {
    title = text.deferred;
    description = {
      form: text.deferredForm,
      data: text.deferredData,
      "other-tab": text.deferredOtherTab,
    }[state.reason];
  } else if (state.status === "error") {
    title = { offline: text.offline, data: text.dataFailed, failed: text.failed }[state.reason];
    description = { offline: text.offlineHint, data: text.dataFailedHint, failed: text.failedHint }[state.reason];
  }
  const canUpdate = state.status === "ready" || (state.status === "error" && state.reason !== "offline");

  return (
    <div className={styles.notice} ref={noticeRef} role="status" aria-live="polite">
      {state.status === "error" && state.reason === "offline"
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
            {state.status === "error" ? text.retry : text.update}
          </button>
        </div>
      ) : (
        <button type="button" className={styles.close} onClick={onDismiss} aria-label={text.close}>
          <CloseIcon />
        </button>
      )}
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
