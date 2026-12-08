"use client";

import { ScreenLink as Link } from "./screen-navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import shell from "@/app/page.module.css";
import styles from "./account-control.module.css";
import { CloseIcon, UserIcon } from "./icons";
import { commonAuthError, useAuth } from "@/lib/auth";
import { flushBeforeLogout, useSync } from "@/lib/sync";
import { useGarage } from "@/lib/store";
import { useModal } from "@/lib/use-modal";
import { useT } from "@/lib/i18n/react";

const mobileQuery = "(max-width: 820px)";
const subscribeToViewport = (notify: () => void) => {
  const media = window.matchMedia(mobileQuery);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
const isMobile = () => window.matchMedia(mobileQuery).matches;
const desktopOnServer = () => false;

type Props = {
  // Phones: an icon only, the top bar has no room for a word.
  compact?: boolean;
};

// Guest: a quiet "Войти". Signed in: the person icon opens a small panel with
// the account's email and "Выйти".
export default function AccountControl({ compact }: Props) {
  const t = useT();
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const load = useAuth((s) => s.load);
  const logout = useAuth((s) => s.logout);

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const mobile = useSyncExternalStore(subscribeToViewport, isMobile, desktopOnServer);

  useEffect(load, [load]);

  useEffect(() => {
    if (!open || mobile) return;
    panelRef.current?.focus({ preventScroll: true });
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, mobile]);

  // Until /api/me answers, hold the guest control's exact footprint, invisibly:
  // most visitors are guests, so the row doesn't jump when the answer lands.
  if (status === "unknown") {
    return compact ? (
      <span className={styles.placeholder} aria-hidden="true" />
    ) : (
      <span className={`${styles.signIn} ${styles.ghost}`} aria-hidden="true">
        <UserIcon />
        {t.auth.signIn}
      </span>
    );
  }

  if (status === "guest" || !user) {
    return compact ? (
      <Link href="/login/" className={shell.toolBtn} aria-label={t.auth.signIn} title={t.auth.signIn}>
        <UserIcon />
      </Link>
    ) : (
      <Link href="/login/" className={styles.signIn}>
        <UserIcon />
        {t.auth.signIn}
      </Link>
    );
  }

  async function onLogout() {
    setBusy(true);
    setError("");
    try {
      // Changes not yet on the server would be lost with the session.
      await flushBeforeLogout();
    } catch {
      setError(t.auth.account.unsynced);
      setBusy(false);
      return;
    }
    try {
      await logout();
      setOpen(false);
    } catch (err) {
      setError(commonAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      ref={rootRef}
      className={styles.root}
      // Tabbing away (either direction) closes the panel instead of leaving it over the page.
      onBlur={(e) => {
        if (open && !mobile && !rootRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`${shell.toolBtn} ${styles.trigger}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-haspopup="dialog"
        aria-label={t.auth.account.label(user.email)}
        title={user.email}
      >
        {/* The account's initial, not the guest's person icon: signed in and
            signed out must look different at a glance. */}
        <span className={styles.avatar} aria-hidden="true">{initial(user.email)}</span>
      </button>
      {open && mobile ? createPortal(
        <AccountSheet
          id={panelId}
          email={user.email}
          userId={user.id}
          busy={busy}
          error={error}
          onClose={() => setOpen(false)}
          onLogout={onLogout}
        />,
        document.body,
      ) : open ? (
        <div id={panelId} ref={panelRef} className={styles.panel} role="dialog" aria-labelledby={`${panelId}-title`} tabIndex={-1}>
          <div className={styles.who}>
            <span className={`${styles.avatar} ${styles.panelAvatar}`} aria-hidden="true">{initial(user.email)}</span>
            <div className={styles.identityText}>
              <h2 id={`${panelId}-title`} className={styles.accountTitle}>{t.auth.account.myAccount}</h2>
              <span className={styles.email}>{user.email}</span>
              <AccountSyncStatus userId={user.id} />
            </div>
          </div>
          <button type="button" className={styles.logout} onClick={onLogout} disabled={busy}>
            <SignOutIcon />
            {busy ? t.auth.account.signingOut : t.auth.account.signOutAccount}
          </button>
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function AccountSheet({ id, email, userId, busy, error, onClose, onLogout }: {
  id: string;
  email: string;
  userId: string;
  busy: boolean;
  error: string;
  onClose: () => void;
  onLogout: () => void;
}) {
  const t = useT();
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const { dismiss, overlayClick, trapTab } = useModal(true, onClose, dialogRef);

  return (
    <div className={styles.overlay} role="presentation" onClick={overlayClick}>
      <div
        ref={dialogRef}
        id={id}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(event) => trapTab(event, dialogRef.current)}
      >
        <span className={styles.handle} aria-hidden="true" />
        <div className={styles.header}>
          <h2 id={titleId}>{t.auth.account.title}</h2>
          <button type="button" className={styles.close} onClick={dismiss} aria-label={t.common.close}>
            <CloseIcon />
          </button>
        </div>
        <div className={styles.identity}>
          <span className={`${styles.avatar} ${styles.profileAvatar}`} aria-hidden="true">{initial(email)}</span>
          <div className={styles.identityText}>
            <span className={styles.email}>{email}</span>
            <AccountSyncStatus userId={userId} />
          </div>
        </div>
        <div className={styles.sheetActions}>
          <button type="button" className={styles.logout} onClick={onLogout} disabled={busy}>
            <SignOutIcon />
            {busy ? t.auth.account.signingOut : t.auth.account.signOutAccount}
          </button>
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
        </div>
      </div>
    </div>
  );
}

function AccountSyncStatus({ userId }: { userId: string }) {
  const t = useT();
  const offline = useSync((state) => state.offline);
  const refused = useSync((state) => state.refused);
  const garageOwner = useGarage((state) => state.ownerId);
  const waiting = garageOwner !== userId;
  const status = refused ? t.auth.account.pendingSync : offline ? t.garage.offlineMode
    : waiting ? t.auth.account.syncing : t.garage.synced;
  return <p className={`${styles.syncStatus} ${refused || offline || waiting ? styles.syncPending : ""}`} role="status">{status}</p>;
}

function SignOutIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 4H5v16h4M10 12h10m-4-4 4 4-4 4" />
    </svg>
  );
}

function initial(email: string): string {
  return ([...email.trim()][0] ?? "?").toLocaleUpperCase();
}
