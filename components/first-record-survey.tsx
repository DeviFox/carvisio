"use client";

import { useEffect, useId, useState } from "react";
import { CheckIcon, CloseIcon } from "./icons";
import { reachGoal } from "./yandex-metrika";
import { useT } from "@/lib/i18n/react";
import s from "./onboarding.module.css";

// Asks owners whose car is still empty why they haven't added a record.
// Shown once per browser: in the first visit after a while on the car page,
// or shortly after opening the car on a later visit. Answers go to Metrica, which reaches more
// visitors than our API does.

const storageKey = "carvisio.survey.first-record.v1";
const firstVisitDelayMs = 30_000;
const returnDelayMs = 10_000;
const exitIntentAfterMs = 30_000;
// Metrica's own session timeout: a car older than this was made on an earlier visit.
const visitLengthMs = 30 * 60 * 1000;

type Reason = "browsing" | "noValue" | "tooLong" | "noData" | "broken";
type Step = "hidden" | "question" | "reasons" | "thanks";

function answered(): boolean {
  try {
    return localStorage.getItem(storageKey) !== null;
  } catch {
    return true; // Without storage it would come back on every visit.
  }
}

function remember(value: string) {
  try {
    localStorage.setItem(storageKey, value);
  } catch {
    // Already guarded by answered().
  }
}

function readVisibleMs(key: string): number {
  try {
    return Number(sessionStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

function saveVisibleMs(key: string, ms: number) {
  try {
    sessionStorage.setItem(key, String(ms));
  } catch {
    // The count still runs for this page.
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

export default function FirstRecordSurvey({ vehicleId, vehicleCreatedAt }: { vehicleId: string; vehicleCreatedAt: string }) {
  const titleId = useId();
  const t = useT().garage.survey;
  const [step, setStep] = useState<Step>("hidden");
  const [order] = useState(() => shuffle<Reason>(["browsing", "noValue", "tooLong", "noData"]));
  const [visit] = useState(() =>
    Date.now() - new Date(vehicleCreatedAt).getTime() > visitLengthMs ? "return" : "first_visit");
  const [trigger, setTrigger] = useState<string>(visit);

  useEffect(() => {
    if (answered()) return;
    let shown = false;
    const show = (by: string) => {
      if (shown || answered()) return;
      shown = true;
      setTrigger(by);
      setStep("question");
      reachGoal("survey_shown", { survey: { trigger: by } });
    };

    // Time counts only while the tab is visible, and adds up across visits to
    // this car's page within the browser session, so hopping to the garage
    // and back doesn't start over.
    const timeKey = `carvisio.survey.visible-ms.${vehicleId}`;
    let visibleMs = readVisibleMs(timeKey);
    let last = Date.now();
    const delay = visit === "return" ? returnDelayMs : firstVisitDelayMs;
    const tick = setInterval(() => {
      const now = Date.now();
      // Throttled or suspended timers can jump; one tick never counts for more than 2 s.
      if (document.visibilityState === "visible") visibleMs += Math.min(now - last, 2_000);
      last = now;
      saveVisibleMs(timeKey, visibleMs);
      if (visibleMs >= delay) show(visit);
    }, 1_000);

    // On a computer, the pointer leaving through the top of the window (to the
    // tabs or the close button) is the last chance to ask on a first visit.
    const onLeave = (e: MouseEvent) => {
      if (e.relatedTarget === null && e.clientY <= 0 && visibleMs >= exitIntentAfterMs) show("exit_intent");
    };
    const exitIntent = visit === "first_visit" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (exitIntent) document.addEventListener("mouseout", onLeave);
    return () => {
      clearInterval(tick);
      if (exitIntent) document.removeEventListener("mouseout", onLeave);
    };
  }, [vehicleId, visit]);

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
