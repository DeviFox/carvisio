"use client";

import { useId, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { getConfirmation, settleConfirmation, subscribeToConfirmation } from "@/lib/confirmation";
import { useT } from "@/lib/i18n/react";
import { useModal } from "@/lib/use-modal";
import s from "./dialog.module.css";
import styles from "./confirmation-dialog.module.css";

export default function ConfirmationDialogHost() {
  const request = useSyncExternalStore(subscribeToConfirmation, getConfirmation, () => null);
  return request ? <ConfirmationDialog request={request} /> : null;
}

function ConfirmationDialog({ request }: { request: NonNullable<ReturnType<typeof getConfirmation>> }) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const t = useT();
  const { overlayClick, trapTab, close, animateClose } = useModal(
    true,
    () => settleConfirmation(request, false),
    dialogRef,
    { initialFocus: cancelRef },
  );

  const formPageOpen = document.documentElement.hasAttribute("data-modal-page");
  const overlay = (
    <div
      className={`${s.overlay} ${s.confirmationOverlay} ${styles.overlay}`}
      data-modal-page-layer={formPageOpen ? "" : undefined}
      onClick={overlayClick}
      role="presentation"
    >
      <div
        ref={dialogRef}
        className={`${s.dialog} ${styles.dialog}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(event) => trapTab(event, dialogRef.current)}
      >
        <h2 id={titleId} className={s.title}>{request.message}</h2>
        <div className={styles.actions} data-modal-footer>
          <button type="button" className={s.ghostBtn} ref={cancelRef} onClick={close}>
            {t.common.cancel}
          </button>
          <button type="button" className={s.dangerBtn} onClick={() => animateClose(() => settleConfirmation(request, true))}>
            {request.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
  return formPageOpen ? createPortal(overlay, document.body) : overlay;
}
