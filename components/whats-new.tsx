"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import shell from "@/app/page.module.css";
import { useAuth } from "@/lib/auth";
import { intlTag } from "@/lib/i18n";
import { useLocale, useT } from "@/lib/i18n/react";
import { useGarage } from "@/lib/store";
import { useModal } from "@/lib/use-modal";
import {
  hasUnreadRelease,
  markReleasesRead,
  rememberGuestSince,
  subscribeToReleaseReads,
  visibleReleaseNotes,
} from "@/lib/whats-new";
import { CloseIcon, LightbulbIcon, NewsIcon } from "./icons";
import d from "./dialog.module.css";
import styles from "./whats-new.module.css";

const unreadOnServer = () => false;

export default function WhatsNew() {
  const t = useT().whatsNew;
  const status = useAuth((state) => state.status);
  const user = useAuth((state) => state.user);
  const scope = user ? `account.${user.id}` : status === "guest" ? "guest" : null;
  const [open, setOpen] = useState(false);
  const unread = useSyncExternalStore(
    subscribeToReleaseReads,
    () => scope !== null && hasUnreadRelease(visibleReleaseNotes(!!user), scope, user?.createdAt),
    unreadOnServer,
  );

  useEffect(() => {
    if (status !== "guest") return;
    const { ownerId, vehicles } = useGarage.getState();
    let since = Date.now();
    // Older guest garages predate the first-visit flag.
    if (ownerId === null) {
      for (const vehicle of vehicles) {
        const createdAt = Date.parse(vehicle.createdAt);
        if (!vehicle.isDemo && createdAt < since) since = createdAt;
      }
    }
    rememberGuestSince(since);
  }, [status]);

  useEffect(() => {
    if (open && scope !== null) markReleasesRead(visibleReleaseNotes(scope !== "guest"), scope);
  }, [open, scope]);

  return (
    <>
      <button
        type="button"
        className={`${shell.toolBtn} ${styles.trigger} ${unread ? styles.unread : ""}`}
        aria-label={unread ? t.unread : t.title}
        title={unread ? t.unread : t.title}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {unread ? <LightbulbIcon /> : <NewsIcon />}
        <span className={styles.label}>{t.title}</span>
      </button>
      {open && createPortal(
        <WhatsNewDialog inAccount={!!user} onClose={() => setOpen(false)} />,
        document.body,
      )}
    </>
  );
}

function WhatsNewDialog({ inAccount, onClose }: { inAccount: boolean; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const { dismiss, overlayClick, trapTab } = useModal(true, onClose, dialogRef);
  const notes = visibleReleaseNotes(inAccount);
  const formatDate = new Intl.DateTimeFormat(intlTag(locale), { dateStyle: "long", timeZone: "UTC" });

  return (
    <div className={d.overlay} role="presentation" onClick={overlayClick}>
      <div
        ref={dialogRef}
        className={`${d.dialog} ${d.narrow}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(event) => trapTab(event, dialogRef.current)}
      >
        <div className={d.header}>
          <h2 className={d.title} id={titleId}>{t.whatsNew.title}</h2>
          <button type="button" className={d.close} onClick={dismiss} aria-label={t.common.close}>
            <CloseIcon />
          </button>
        </div>
        {notes.length ? (
          <ul className={styles.notes}>
            {notes.map((note) => (
              <li key={note.id}>
                <time dateTime={note.publishedAt}>{formatDate.format(new Date(note.publishedAt))}</time>
                <h3>{note.text[locale].title}</h3>
                <p>{note.text[locale].description}</p>
              </li>
            ))}
          </ul>
        ) : <p className={d.subtitle}>{t.whatsNew.empty}</p>}
      </div>
    </div>
  );
}
