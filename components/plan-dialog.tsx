"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, CloseIcon, PlusIcon } from "./icons";
import { errorAttrs, RecordDateField, toNumber } from "./add-event-parts";
import { PlanDue } from "./planned-work";
import { confirmAction } from "@/lib/confirmation";
import { plans } from "@/lib/i18n/messages/plans";
import { useLocale, useT } from "@/lib/i18n/react";
import { groupInt, groupedChange, intText } from "@/lib/number-input";
import { useCarGarage } from "@/lib/store";
import type { MaintenanceReminder, Vehicle } from "@/lib/types";
import { useConfirmClose, useIOSFormPage, useModal } from "@/lib/use-modal";
import { useFormMotion } from "@/lib/use-form-motion";
import s from "./dialog.module.css";
import p from "./planned-work.module.css";

type Props = {
  vehicle: Vehicle;
  reminder?: MaintenanceReminder;
  readOnly: boolean;
  onClose: () => void;
};

type DueMode = "none" | "date" | "mileage" | "both";
type Errors = Partial<Record<"title" | "date" | "mileage" | "notes", string>>;

function validDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith("0000-")) return false;
  const parsed = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

export default function PlanDialog({ vehicle, reminder, readOnly, onClose }: Props) {
  const baseId = useId();
  const t = useT();
  const text = plans[useLocale()];
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const removeOnClose = useRef<string | null>(null);
  const addReminder = useCarGarage((state) => state.addReminder);
  const updateReminder = useCarGarage((state) => state.updateReminder);
  const deleteReminder = useCarGarage((state) => state.deleteReminder);
  const [editing, setEditing] = useState(!reminder);
  const initialMode: DueMode = reminder?.dueAtDate
    ? reminder.dueAtMileageKm !== undefined ? "both" : "date"
    : reminder?.dueAtMileageKm !== undefined ? "mileage" : "none";
  const [dueMode, setDueMode] = useState<DueMode>(initialMode);
  const [title, setTitle] = useState(reminder?.title ?? "");
  const [date, setDate] = useState(reminder?.dueAtDate?.slice(0, 10) ?? "");
  const [mileage, setMileage] = useState(intText(reminder?.dueAtMileageKm));
  const [notes, setNotes] = useState(reminder?.notes ?? "");
  const [notesOpen, setNotesOpen] = useState(!!reminder?.notes);
  const [errors, setErrors] = useState<Errors>({});
  const showForm = editing && !readOnly;
  const hasDate = dueMode === "date" || dueMode === "both";
  const hasMileage = dueMode === "mileage" || dueMode === "both";
  const dueModes: { value: DueMode; label: string }[] = [
    { value: "none", label: text.noDeadline },
    { value: "date", label: text.byDate },
    { value: "mileage", label: text.byMileage },
  ];
  // Existing plans can have both limits. Keep that option while editing them.
  if (initialMode === "both") dueModes.push({ value: "both", label: text.byBoth });
  const confirmDismiss = useConfirmClose(
    [title.trim(), dueMode, hasDate ? date : "", hasMileage ? mileage : "", notes.trim()],
    [reminder?.title.trim() ?? "", initialMode, reminder?.dueAtDate?.slice(0, 10) ?? "",
      intText(reminder?.dueAtMileageKm), reminder?.notes?.trim() ?? ""],
  );
  const formPage = useIOSFormPage();
  const { overlayClick, trapTab, close, dismiss } = useModal(true, () => {
    if (removeOnClose.current) deleteReminder(removeOnClose.current);
    onClose();
  }, dialogRef, {
    initialFocus: titleRef,
    confirmDismiss: showForm ? confirmDismiss : undefined,
    formPage,
  });
  // The iOS form page scrolls with the document; there is no dialog height to ease.
  useFormMotion(dialogRef, !formPage);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = title.trim();
    const mileageKm = hasMileage && mileage.trim() ? toNumber(mileage) : undefined;
    const next: Errors = {};
    if (!name || [...name].length > 200) next.title = text.titleError;
    if (hasDate && !validDay(date)) next.date = text.dateError;
    if (hasMileage && (mileageKm === undefined || !Number.isInteger(mileageKm) || mileageKm < 0 || mileageKm > 100_000_000)) {
      next.mileage = text.mileageError;
    }
    if ([...notes.trim()].length > 10_000) next.notes = text.notesError;
    setErrors(next);
    if (Object.keys(next).length > 0) {
      const form = event.currentTarget;
      requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }

    const changes = {
      title: name,
      dueAtDate: hasDate ? date : undefined,
      dueAtMileageKm: mileageKm,
      notes: notes.trim() || undefined,
    };
    if (reminder) updateReminder(reminder.id, changes);
    else addReminder({ ...changes, vehicleId: vehicle.id });
    close();
  }

  function edit() {
    if (!reminder) return;
    setTitle(reminder.title);
    setDate(reminder.dueAtDate?.slice(0, 10) ?? "");
    setDueMode(initialMode);
    setMileage(intText(reminder.dueAtMileageKm));
    setNotes(reminder.notes ?? "");
    setNotesOpen(!!reminder.notes);
    setErrors({});
    setEditing(true);
    requestAnimationFrame(() => {
      if (window.matchMedia("(pointer: fine)").matches) titleRef.current?.focus({ preventScroll: true });
    });
  }

  async function remove() {
    if (reminder && await confirmAction(text.deleteConfirm, text.delete)) {
      removeOnClose.current = reminder.id;
      close();
    }
  }

  function toggleDone() {
    if (!reminder) return;
    updateReminder(reminder.id, { status: reminder.status === "open" ? "done" : "open" });
    close();
  }

  return createPortal(
    <div
      className={s.overlay}
      data-modal-page-layer={formPage ? "" : undefined}
      data-modal-form-page={formPage ? "" : undefined}
      role="presentation"
      onClick={formPage ? undefined : overlayClick}
    >
      <div
        ref={dialogRef}
        className={`${s.dialog} ${p.dialog}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${baseId}-heading`}
        onKeyDown={(event) => trapTab(event, dialogRef.current)}
      >
        <header className={`${s.header} ${p.dialogHeader}`}>
          <div className={s.titleGroup}>
            <h2 className={`${s.title} ${p.detailTitle}`} id={`${baseId}-heading`}>
              {showForm ? reminder ? text.edit : text.add : reminder?.title}
            </h2>
            <p className={s.subtitle}>{vehicle.name}</p>
          </div>
          <button type="button" className={s.close} aria-label={t.common.close} onClick={dismiss}><CloseIcon /></button>
        </header>
        {showForm ? (
          <form className={`${s.form} ${p.form}`} onSubmit={onSubmit} noValidate>
            <div className={s.field}>
              <label className={s.label} htmlFor={`${baseId}-title`}>{text.titleLabel}</label>
              <input
                id={`${baseId}-title`}
                ref={titleRef}
                className={`${s.input} ${errors.title ? s.invalid : ""}`}
                value={title}
                placeholder={text.titlePlaceholder}
                onChange={(event) => {
                  setTitle(event.target.value);
                  if (errors.title) setErrors({ ...errors, title: undefined });
                }}
                {...errorAttrs(`${baseId}-title`, errors.title)}
                required
              />
              {errors.title && <span className={s.error} id={`${baseId}-title-error`}>{errors.title}</span>}
            </div>
            <fieldset className={p.schedule}>
              <legend className={s.label}>{text.when}</legend>
              <div className={p.dueModes}>
                {dueModes.map((mode) => (
                  <label className={p.dueMode} key={mode.value}>
                    <input type="radio" name={`${baseId}-due-mode`} value={mode.value}
                      checked={dueMode === mode.value} onChange={() => {
                        setDueMode(mode.value);
                        setErrors({ ...errors, date: undefined, mileage: undefined });
                      }} />
                    <span>{mode.label}</span>
                  </label>
                ))}
              </div>
              {hasDate && <RecordDateField
                id={`${baseId}-date`}
                value={date}
                onChange={(value) => {
                  setDate(value);
                  if (errors.date) setErrors({ ...errors, date: undefined });
                }}
                maxDate="9999-12-31"
                required
                error={errors.date}
              />}
              {hasMileage && <div className={s.field}>
                <label className={s.label} htmlFor={`${baseId}-mileage`}>{t.records.mileage}</label>
                <div className={s.suffixInput}>
                  <input id={`${baseId}-mileage`} className={`${s.input} ${errors.mileage ? s.invalid : ""}`}
                    type="text" inputMode="numeric" autoComplete="off" required
                    value={mileage} placeholder={text.mileagePlaceholder}
                    onChange={groupedChange(groupInt, (value) => {
                      setMileage(value);
                      if (errors.mileage) setErrors({ ...errors, mileage: undefined });
                    })} {...errorAttrs(`${baseId}-mileage`, errors.mileage)} />
                  <span className={s.suffix}>{t.common.kmUnit}</span>
                </div>
                {errors.mileage && <span className={s.error} id={`${baseId}-mileage-error`}>{errors.mileage}</span>}
              </div>}
            </fieldset>
            {notesOpen ? <div className={s.field}>
              <label className={s.label} htmlFor={`${baseId}-notes`}>
                {text.comment}<span className={s.optional}>{t.common.optional}</span>
              </label>
              <textarea id={`${baseId}-notes`} ref={notesRef} className={`${s.textarea} ${errors.notes ? s.invalid : ""}`}
                value={notes} placeholder={text.commentPlaceholder} rows={3}
                onChange={(event) => {
                  setNotes(event.target.value);
                  if (errors.notes) setErrors({ ...errors, notes: undefined });
                }} {...errorAttrs(`${baseId}-notes`, errors.notes)} />
              {errors.notes && <span className={s.error} id={`${baseId}-notes-error`}>{errors.notes}</span>}
            </div> : (
              <button type="button" className={p.addComment} onClick={() => {
                setNotesOpen(true);
                requestAnimationFrame(() => {
                  if (window.matchMedia("(pointer: fine)").matches) notesRef.current?.focus();
                });
              }}>
                <PlusIcon aria-hidden="true" />{text.addComment}
              </button>
            )}
            <footer className={`${s.footer} ${p.formFooter}`} data-modal-footer>
              <button type="button" className={s.ghostBtn} onClick={dismiss}>{t.common.cancel}</button>
              <button type="submit" className={s.primary} data-press-feedback>{reminder ? t.common.save : text.submit}</button>
            </footer>
          </form>
        ) : reminder && (
          <>
            <div className={p.details}>
              <p><PlanDue reminder={reminder} /></p>
              {reminder.notes && <p className={s.recordNotes}>{reminder.notes}</p>}
              {reminder.status !== "open" && <p>{reminder.status === "done" ? text.done : text.dismissed}</p>}
              {!readOnly && <button type="button" className={`${s.subtitleLink} ${p.edit}`} onClick={edit}>{text.edit}</button>}
            </div>
            {!readOnly && (
              <footer className={`${s.footer} ${p.detailActions}`} data-modal-footer>
                <button type="button" className={s.deleteLink} onClick={() => void remove()}>{text.delete}</button>
                <button type="button" className={s.primary} onClick={toggleDone} data-press-feedback>
                  {reminder.status === "open" ? <><CheckIcon />{text.markDone}</> : text.restore}
                </button>
              </footer>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
