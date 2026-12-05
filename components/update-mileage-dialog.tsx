"use client";

import { FormEvent, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import s from "./dialog.module.css";
import { ArrowRightIcon, CloseIcon } from "./icons";
import ContextTip from "./context-tip";
import { useConfirmClose, useIOSFormPage, useModal } from "@/lib/use-modal";
import { useCarGarage } from "@/lib/store";
import { formatKm } from "@/lib/compute";
import { groupInt, groupedChange, intText } from "@/lib/number-input";
import type { Vehicle } from "@/lib/types";
import { useT } from "@/lib/i18n/react";

type Props = {
  onClose: () => void;
  vehicle: Vehicle;
};

export default function UpdateMileageDialog({ onClose, vehicle }: Props) {
  const titleId = useId();
  const t = useT();
  const dialogRef = useRef<HTMLDivElement>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const updateMileage = useCarGarage((s) => s.updateMileage);

  const [mileage, setMileage] = useState(intText(vehicle.currentMileageKm));
  const [error, setError] = useState<string | null>(null);
  const confirmDismiss = useConfirmClose([mileage.trim()]);
  const formPage = useIOSFormPage();
  const { overlayClick, trapTab, close, dismiss } = useModal(true, onClose, dialogRef, {
    initialFocus: firstFieldRef,
    confirmDismiss,
    formPage,
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const digits = mileage.replace(/\s/g, "");
    const n = Number(digits);
    if (!digits || !Number.isSafeInteger(n) || n < 0) {
      setError(t.common.mileageDigits);
      return;
    }
    updateMileage(vehicle.id, n);
    setError(null);
    close();
  }

  const overlay = (
    <div
      className={s.overlay}
      data-modal-page-layer={formPage ? "" : undefined}
      data-modal-form-page={formPage ? "" : undefined}
      onClick={formPage ? undefined : overlayClick}
      role="presentation"
    >
      <div
        ref={dialogRef}
        className={`${s.dialog} ${s.narrow} ${s.mileageDialog}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => trapTab(e, dialogRef.current)}
      >
        <div className={s.header}>
          <div className={s.titleGroup}>
            <h2 className={s.title} id={titleId}>{t.records.updateMileage}</h2>
            <p className={s.subtitle}>
              {vehicle.currentMileageKm !== undefined
                ? t.records.currentMileage(formatKm(vehicle.currentMileageKm))
                : t.records.mileageNotSetYet}
            </p>
          </div>
          <button type="button" className={s.close} onClick={dismiss} aria-label={t.common.close}>
            <CloseIcon />
          </button>
        </div>

        <form className={s.form} onSubmit={onSubmit} noValidate>
          <div className={s.field}>
            <label className={s.label} htmlFor="mu-mileage">
              {t.records.newMileage} <span className={s.required} aria-hidden="true">*</span>
            </label>
            <div className={s.suffixInput}>
              <input
                id="mu-mileage"
                ref={firstFieldRef}
                type="text"
                inputMode="numeric"
                enterKeyHint="done"
                className={`${s.input} ${error ? s.invalid : ""}`}
                value={mileage}
                onChange={groupedChange(groupInt, setMileage)}
                aria-invalid={!!error}
                aria-describedby={error ? "mu-err" : undefined}
                required
              />
              <span className={s.suffix}>{t.common.kmUnit}</span>
            </div>
            {error ? (
              <span className={s.error} id="mu-err">{error}</span>
            ) : (
              <span className={s.hint}>
                {t.car.mileageHint}
              </span>
            )}
          </div>

          <ContextTip topic="mileage" />

          <div className={s.footer} data-modal-footer>
            <button type="button" className={s.ghostBtn} onClick={dismiss}>
              {t.common.cancel}
            </button>
            <button type="submit" className={s.primary} data-press-feedback>
              {t.common.save}
              <ArrowRightIcon />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
  return formPage ? createPortal(overlay, document.body) : overlay;
}
