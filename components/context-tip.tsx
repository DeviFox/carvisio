"use client";

import { useEffect, useRef, useState } from "react";
import { CloseIcon } from "./icons";
import { useT } from "@/lib/i18n/react";
import s from "./onboarding.module.css";

type Topic = "replacement" | "mileage" | "repeat";
const seenInPage = new Set<Topic>();

function wasShown(topic: Topic) {
  if (seenInPage.has(topic)) return true;
  try {
    return localStorage.getItem(`carvisio.tip.${topic}`) === "1";
  } catch {
    return false;
  }
}

function markShown(topic: Topic) {
  seenInPage.add(topic);
  try {
    localStorage.setItem(`carvisio.tip.${topic}`, "1");
  } catch {
    // Remember the tip for this visit when browser storage is unavailable.
  }
}

export default function ContextTip({ topic }: { topic: Topic }) {
  const t = useT();
  const tipRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => !wasShown(topic));

  useEffect(() => {
    const tip = tipRef.current;
    if (!visible || !tip) return;
    if (typeof IntersectionObserver === "undefined") {
      markShown(topic);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.intersectionRatio >= 0.5)) return;
      markShown(topic);
      observer.disconnect();
    }, { threshold: 0.5 });
    observer.observe(tip);
    return () => observer.disconnect();
  }, [topic, visible]);

  if (!visible) return null;
  return (
    <div className={s.tip} ref={tipRef} data-context-tip={topic}>
      <p>{t.garage.tips[topic]}</p>
      <button type="button" className={s.tipClose} onClick={() => {
        markShown(topic);
        tipRef.current?.nextElementSibling?.querySelector<HTMLElement>("button, textarea, input")?.focus({ preventScroll: true });
        setVisible(false);
      }} aria-label={t.garage.tips.dismiss}>
        <CloseIcon aria-hidden="true" />
      </button>
    </div>
  );
}
