"use client";

import { useEffect, useState } from "react";
import styles from "./auth.module.css";
import { CheckIcon, CloseIcon } from "./icons";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n/react";

const toastDuration = 4500;

export default function AuthNotice({ floating = false }: { floating?: boolean }) {
  const t = useT();
  const [text, setText] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const notice = useAuth((s) => floating ? s.signInNotice : s.notice);
  const clearNotice = useAuth((s) => floating ? s.clearSignInNotice : s.clearNotice);

  useEffect(() => {
    if (!notice) return;
    // The live region below mounts empty and fills a frame later: text that is
    // already there when a region appears is not announced by screen readers.
    const frame = requestAnimationFrame(() => {
      setText(notice);
      setLeaving(false);
      if (!floating) clearNotice();
    });
    return () => cancelAnimationFrame(frame);
  }, [notice, clearNotice, floating]);

  useEffect(() => {
    if (!floating || !text || leaving) return;
    const timer = window.setTimeout(() => setLeaving(true), toastDuration);
    return () => window.clearTimeout(timer);
  }, [floating, text, leaving]);

  function dismiss() {
    if (floating) setLeaving(true);
    else setText(null);
  }

  return (
    <div role="status" className={floating ? styles.noticeOverlay : undefined}>
      {text ? (
        <div
          className={`${styles.success} ${styles.notice}${floating ? ` ${styles.noticeToast}` : ""}`}
          data-leaving={leaving || undefined}
          onAnimationEnd={(event) => {
            if (leaving && event.target === event.currentTarget) {
              setText(null);
              clearNotice();
            }
          }}
        >
          <CheckIcon className={styles.successIcon} />
          <div>{text}</div>
          <button type="button" className={styles.noticeClose} onClick={dismiss} aria-label={t.auth.closeNotice}>
            <CloseIcon />
          </button>
        </div>
      ) : null}
    </div>
  );
}
