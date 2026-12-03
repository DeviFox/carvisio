"use client";

import { useId, useState } from "react";
import { ArrowRightIcon, CheckIcon } from "./icons";
import { useT } from "@/lib/i18n/react";
import s from "./onboarding.module.css";

type Props = {
  vehicleId: string;
  hasMileage: boolean;
  hasService: boolean;
  onMileage: () => void;
  onService: () => void;
};

export default function VehicleSetup({ vehicleId, hasMileage, hasService, onMileage, onService }: Props) {
  const titleId = useId();
  const t = useT().garage.setup;
  const storageKey = `carvisio.setup.dismissed.${vehicleId}`;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });

  function dismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(storageKey, "1");
    } catch {
      // Dismissal still applies until the card is opened again.
    }
  }

  if (dismissed || (hasMileage && hasService)) return null;
  const steps = [
    { label: t.vehicle, complete: true },
    { label: t.mileage, complete: hasMileage, action: onMileage },
    { label: t.service, complete: hasService, action: onService },
  ];
  const complete = steps.filter((step) => step.complete).length;

  return (
    <section className={s.setup} aria-labelledby={titleId}>
      <div className={s.setupHeader}>
        <h2 id={titleId}>{t.title}</h2>
        <span aria-live="polite">{t.count(complete)}</span>
      </div>
      <progress className={s.progress} value={complete} max={steps.length} aria-labelledby={titleId} />
      <ul className={s.steps}>
        {steps.map((step) => (
          <li key={step.label}>
            {step.complete ? (
              <span className={s.complete}>
                <CheckIcon aria-hidden="true" /><span className="sr-only">{t.completed} </span>{step.label}
              </span>
            ) : (
              <button type="button" className={s.step} onClick={step.action}>
                <span className={s.unchecked} aria-hidden="true" />{step.label}<ArrowRightIcon aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className={s.later} onClick={dismiss}>{t.later}</button>
    </section>
  );
}
