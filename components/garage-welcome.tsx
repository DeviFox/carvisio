"use client";

import { useId, useRef } from "react";
import { ArrowRightIcon, CloseIcon, PlusIcon } from "./icons";
import { ScreenLink, useScreenRouter } from "./screen-navigation";
import { DEMO_PATH } from "@/lib/demo-garage";
import { useT } from "@/lib/i18n/react";
import { useModal } from "@/lib/use-modal";
import d from "./dialog.module.css";
import s from "./garage-welcome.module.css";

const SEEN_KEY = "carvisio.welcome.seen";
let seenInPage = false;

export function hasSeenGarageWelcome() {
  if (seenInPage) return true;
  try {
    return localStorage.getItem(SEEN_KEY) === "1" || localStorage.getItem("carvisio.intro.dismissed") === "1";
  } catch {
    return false;
  }
}

export function rememberGarageWelcome() {
  if (seenInPage) return;
  seenInPage = true;
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Keep the welcome dismissed for the current visit.
  }
}

export default function GarageWelcome({ signedIn, onClose, onAddCar }: {
  signedIn: boolean;
  onClose: () => void;
  onAddCar: () => void;
}) {
  const { garage, common } = useT();
  const t = garage.welcome;
  const titleId = useId();
  const descriptionId = useId();
  const card = useRef<HTMLDivElement>(null);
  const { close, overlayClick, trapTab, animateClose } = useModal(true, onClose, card);
  const router = useScreenRouter();

  return (
    <div className={d.overlay} role="presentation" onClick={overlayClick}>
      <div
        ref={card}
        className={s.card}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onKeyDown={(event) => trapTab(event, card.current)}
      >
        <button type="button" className={`${d.close} ${s.close}`} aria-label={common.close} onClick={close}>
          <CloseIcon aria-hidden="true" />
        </button>
        <div className={s.main}>
          <div className={s.copy}>
            <h2 id={titleId}>{t.title}</h2>
            <p id={descriptionId}>{t.description}</p>
            <button type="button" className={`${d.primary} ${s.add}`} onClick={() => animateClose(onAddCar)}>
              <PlusIcon aria-hidden="true" /> {garage.addCar}
            </button>
            {!signedIn && <p className={s.note}>{t.noAccount}</p>}
          </div>
          <div className={s.car} aria-hidden="true" />
        </div>
        <div className={s.footer}>
          <div>
            <p className={s.demoTitle}>{t.demoTitle}</p>
            <p className={s.demoDescription}>{t.demoDescription}</p>
          </div>
          <ScreenLink href={DEMO_PATH} className={s.demoLink} onNavigate={(event) => {
            event.preventDefault();
            animateClose(() => {
              onClose();
              router.push(DEMO_PATH);
            });
          }}>
            {t.demoAction} <ArrowRightIcon aria-hidden="true" />
          </ScreenLink>
        </div>
      </div>
    </div>
  );
}
