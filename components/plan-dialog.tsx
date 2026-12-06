"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, CloseIcon } from "./icons";
import { errorAttrs, RecordDateField } from "./add-event-parts";
import { PlanDue } from "./planned-work";
import { componentLabel, sortComponentsByName } from "@/lib/compute";
import { confirmAction } from "@/lib/confirmation";
import { plans } from "@/lib/i18n/messages/plans";
import { useLocale, useT } from "@/lib/i18n/react";
import { useCarGarage } from "@/lib/store";
import type { Component, MaintenanceReminder, Vehicle } from "@/lib/types";
import { useConfirmClose, useIOSFormPage, useModal } from "@/lib/use-modal";
import s from "./dialog.module.css";
import p from "./planned-work.module.css";

type Props = {
  vehicle: Vehicle;
  reminder?: MaintenanceReminder;
  components: Component[];
  readOnly: boolean;
  onClose: () => void;
};

function validDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith("0000-")) return false;
  const parsed = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

export default function PlanDialog({ vehicle, reminder, components, readOnly, onClose }: Props) {
  const baseId = useId();
  const t = useT();
  const text = plans[useLocale()];
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const removeOnClose = useRef<string | null>(null);
  const addReminder = useCarGarage((state) => state.addReminder);
  const updateReminder = useCarGarage((state) => state.updateReminder);
  const deleteReminder = useCarGarage((state) => state.deleteReminder);
  const [editing, setEditing] = useState(!reminder);
  const [title, setTitle] = useState(reminder?.title ?? "");
  const [date, setDate] = useState(reminder?.dueAtDate?.slice(0, 10) ?? "");
  const [componentId, setComponentId] = useState(reminder?.componentId ?? "");
  const [errors, setErrors] = useState<{ title?: string; date?: string }>({});
  const showForm = editing && !readOnly;
  // Imported mileage-only plans can still be edited without choosing a date.
  const dateRequired = !reminder || (!!reminder.dueAtDate && reminder.dueAtMileageKm === undefined);
  const confirmDismiss = useConfirmClose(
    [title.trim(), date, componentId],
    [reminder?.title.trim() ?? "", reminder?.dueAtDate?.slice(0, 10) ?? "", reminder?.componentId ?? ""],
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
  const linked = components.find((component) => component.id === reminder?.componentId);
  const options = sortComponentsByName(components.filter((component) => !component.isArchived || component.id === reminder?.componentId));

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = title.trim();
    const titleError = !name || [...name].length > 200 ? text.titleError : undefined;
    const dateError = (date ? !validDay(date) : dateRequired) ? text.dateError : undefined;
    setErrors({ title: titleError, date: dateError });
    if (titleError || dateError) {
      (titleError ? titleRef : dateRef).current?.focus();
      return;
    }

    const changes = {
      title: name,
      dueAtDate: date || undefined,
      componentId: options.some((option) => option.id === componentId) ? componentId : undefined,
    };
    if (reminder) updateReminder(reminder.id, changes);
    else addReminder({ ...changes, vehicleId: vehicle.id });
    close();
  }

  function edit() {
    if (!reminder) return;
    setTitle(reminder.title);
    setDate(reminder.dueAtDate?.slice(0, 10) ?? "");
    setComponentId(reminder.componentId ?? "");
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
        className={`${s.dialog} ${s.narrow}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${baseId}-heading`}
        onKeyDown={(event) => trapTab(event, dialogRef.current)}
      >
        <header className={s.header}>
          <div className={s.titleGroup}>
            <h2 className={`${s.title} ${p.detailTitle}`} id={`${baseId}-heading`}>
              {showForm ? reminder ? text.edit : text.add : reminder?.title}
            </h2>
            <p className={s.subtitle}>{vehicle.name}</p>
          </div>
          <button type="button" className={s.close} aria-label={t.common.close} onClick={dismiss}><CloseIcon /></button>
        </header>
        {showForm ? (
          <form className={s.form} onSubmit={onSubmit} noValidate>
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
            <RecordDateField
              id={`${baseId}-date`}
              inputRef={dateRef}
              value={date}
              onChange={(value) => {
                setDate(value);
                if (errors.date) setErrors({ ...errors, date: undefined });
              }}
              maxDate="9999-12-31"
              required={dateRequired}
              error={errors.date}
            />
            {options.length > 0 && (
              <div className={s.field}>
                <label className={s.label} htmlFor={`${baseId}-part`}>{text.component}</label>
                <select
                  id={`${baseId}-part`}
                  className={s.select}
                  value={componentId}
                  onChange={(event) => setComponentId(event.target.value)}
                >
                  <option value="">{text.anyComponent}</option>
                  {options.map((component) => <option value={component.id} key={component.id}>{componentLabel(component)}</option>)}
                </select>
              </div>
            )}
            <footer className={s.footer} data-modal-footer>
              <button type="button" className={s.ghostBtn} onClick={dismiss}>{t.common.cancel}</button>
              <button type="submit" className={s.primary} data-press-feedback>{t.common.save}</button>
            </footer>
          </form>
        ) : reminder && (
          <>
            <div className={p.details}>
              <p><PlanDue reminder={reminder} /></p>
              {linked && <p>{componentLabel(linked)}</p>}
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
