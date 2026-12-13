"use client";

import { useEffect, useId, useState } from "react";
import { CheckIcon, CloseIcon } from "./icons";
import { reachGoal } from "./yandex-metrika";
import { useT } from "@/lib/i18n/react";
import s from "./onboarding.module.css";

// Asked once per browser across the site, regardless of cars or visit count.
// Keep the existing key so earlier answers and dismissals still suppress it.

const storageKey = "carvisio.survey.first-record.v1";
const showDelayMs = 15_000;
const trigger = "site_visit";

type Reason = "browsing" | "noValue" | "tooLong" | "noData" | "broken";
type Step = "hidden" | "question" | "reasons" | "thanks";

function hasBeenShown(): boolean {
  try {
    return localStorage.getItem(storageKey) !== null;
  } catch {
    return true; // Without storage it would come back on every visit.
  }
}

function remember(value: string): boolean {
  try {
    localStorage.setItem(storageKey, value);
    return true;
  } catch {
    return false;
  }
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export default function FirstRecordSurvey() {
  const titleId = useId();
  const t = useT().garage.survey;
  const [step, setStep] = useState<Step>("hidden");
  const [order] = useState(() => shuffle<Reason>(["browsing", "noValue", "tooLong", "noData"]));

  useEffect(() => {
    if (hasBeenShown()) return;
    let visibleMs = 0;
    let last = Date.now();
    // The root host stays mounted while navigating between site pages.
    const tick = setInterval(() => {
      const now = Date.now();
      // Throttled or suspended timers can jump; one tick never counts for more than 2 s.
      if (document.visibilityState === "visible") visibleMs += Math.min(now - last, 2_000);
      last = now;
      if (visibleMs < showDelayMs || document.visibilityState !== "visible"
        || document.documentElement.hasAttribute("data-modal-open")) return;
      clearInterval(tick);
      // Recheck because another tab may already have shown the survey.
      if (hasBeenShown() || !remember("shown")) return;
      setStep("question");
      reachGoal("survey_shown", { survey: { trigger } });
    }, 1_000);

    const onVisibilityChange = () => { last = Date.now(); };
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey && event.newValue !== null) clearInterval(tick);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("storage", onStorage);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (step !== "thanks") return;
    const timer = setTimeout(() => setStep("hidden"), 1_800);
    return () => clearTimeout(timer);
  }, [step]);

  if (step === "hidden") return null;
  if (step === "thanks") {
    return (
      <div className={s.surveyThanks} role="status">
        <CheckIcon aria-hidden="true" />
        <span>{t.thanks}</span>
      </div>
    );
  }

  // "Yes" is a full answer; only "no" asks why.
  function answer(useful: boolean) {
    setStep(useful ? "thanks" : "reasons");
    remember(useful ? "yes" : "no");
    reachGoal(useful ? "survey_yes" : "survey_no", { survey: { trigger } });
  }

  function choose(reason: Reason) {
    setStep("thanks");
    reachGoal("survey_reason", { survey: { trigger, reason } });
  }

  function close() {
    if (step === "question") remember("closed");
    setStep("hidden");
    reachGoal("survey_closed", { survey: { trigger, step } });
  }

  const reasons = [...order, "broken" as const];

  return (
    <section className={`${s.setup} ${s.surveyFloat}`} aria-labelledby={titleId} aria-live="polite">
      <h2 id={titleId} className={s.surveyTitle}>
        {step === "question" ? t.question : t.reasonsTitle}
      </h2>
      {step === "question" && (
        <div className={s.surveyReactions}>
          <button type="button" className={s.surveyReaction} onClick={() => answer(true)} aria-label={t.yes}>
            <span aria-hidden="true">👍</span>
          </button>
          <button type="button" className={s.surveyReaction} onClick={() => answer(false)} aria-label={t.no}>
            <span aria-hidden="true">👎</span>
          </button>
        </div>
      )}
      <button type="button" className={`${s.tipClose} ${s.surveyClose}`} onClick={close} aria-label={t.close}>
        <CloseIcon aria-hidden="true" />
      </button>
      {step === "reasons" && (
        <div className={s.surveyChoices}>
          {reasons.map((reason) => (
            <button key={reason} type="button" className={s.surveyChoice} onClick={() => choose(reason)}>
              {t.reasons[reason]}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
