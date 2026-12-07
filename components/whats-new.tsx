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
  markReleasesRead,
  rememberGuestSince,
  subscribeToReleaseReads,
  unreadReleaseIds,
  visibleReleaseNotes,
} from "@/lib/whats-new";
import { CloseIcon, LightbulbIcon, NewsIcon } from "./icons";
import d from "./dialog.module.css";
import styles from "./whats-new.module.css";

const unreadOnServer = () => false;

export function useReleaseUpdates() {
  const status = useAuth((state) => state.status);
  const user = useAuth((state) => state.user);
  const scope = user ? `account.${user.id}` : status === "guest" ? "guest" : null;
  const unread = useSyncExternalStore(
    subscribeToReleaseReads,
    () => scope !== null && unreadReleaseIds(visibleReleaseNotes(!!user), scope, user?.createdAt).length > 0,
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

  return { unread, scope, inAccount: !!user, accountSince: user?.createdAt };
}

export default function WhatsNew() {
  const t = useT().whatsNew;
  const [open, setOpen] = useState(false);
  const { unread, ...releases } = useReleaseUpdates();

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
        <WhatsNewDialog {...releases} onClose={() => setOpen(false)} />,
        document.body,
      )}
    </>
  );
}

export function WhatsNewDialog({ inAccount, scope, accountSince, onClose }: {
  inAccount: boolean;
  scope: string | null;
  accountSince?: string;
  onClose: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const { dismiss, overlayClick, trapTab } = useModal(true, onClose, dialogRef);
  const notes = visibleReleaseNotes(inAccount);
  // Opening the dialog marks the list as read. Keep its markers visible until it closes.
  const [unreadAtOpen] = useState(() => new Set(scope === null ? [] : unreadReleaseIds(notes, scope, accountSince)));
  useEffect(() => {
    if (scope !== null) markReleasesRead(visibleReleaseNotes(inAccount), scope);
  }, [inAccount, scope]);
  const notesByDay = new Map<string, typeof notes>();
  for (const note of notes) {
    const day = new Date(note.publishedAt).toISOString().slice(0, 10);
    const group = notesByDay.get(day);
    if (group) group.push(note);
    else notesByDay.set(day, [note]);
  }
  const formatDate = new Intl.DateTimeFormat(intlTag(locale), { dateStyle: "long", timeZone: "UTC" });

  return (
    <div className={d.overlay} role="presentation" onClick={overlayClick}>
      <div
        ref={dialogRef}
        className={`${d.dialog} ${styles.dialog}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(event) => trapTab(event, dialogRef.current)}
      >
        <div className={`${d.header} ${styles.header}`}>
          <h2 className={d.title} id={titleId}>{t.whatsNew.title}</h2>
          <button type="button" className={d.close} onClick={dismiss} aria-label={t.common.close}>
            <CloseIcon />
          </button>
        </div>
        <div className={styles.scroll} role="region" aria-labelledby={titleId} tabIndex={0}>
          {notesByDay.size ? (
            <div className={styles.days}>
              {Array.from(notesByDay, ([day, group]) => (
                <section key={day} className={styles.day}>
                  <h3 className={styles.date}><time dateTime={day}>{formatDate.format(new Date(day))}</time></h3>
                  <ul className={styles.notes}>
                    {group.map((note) => (
                      <li key={note.id}>
                        <h4>
                          {unreadAtOpen.has(note.id) && (
                            <>
                              <span className={styles.unreadDot} aria-hidden="true" />
                              <span className="sr-only">{t.whatsNew.unreadNote}. </span>
                            </>
                          )}
                          {note.text[locale].title}
                        </h4>
                        {note.text[locale].description.split("\n\n").map((paragraph) => (
                          <p key={paragraph}>{paragraph}</p>
                        ))}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : <p className={d.subtitle}>{t.whatsNew.empty}</p>}
        </div>
      </div>
    </div>
  );
}
