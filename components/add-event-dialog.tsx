"use client";

import { FormEvent, useId, useMemo, useRef, useState } from "react";
import s from "./dialog.module.css";
import { CalendarClockIcon, ChevronDownIcon, CloseIcon } from "./icons";
import { useConfirmClose, useModal } from "@/lib/use-modal";
import { useFormMotion } from "@/lib/use-form-motion";
import { useCarGarage, useGarage, useGarageStore } from "@/lib/store";
import { hasReplacementIntervals, offerPushAfterFirstInterval } from "@/lib/push-offer";
import { eventTypeLabel, componentLabel, findActiveInstalledPart, findComponentByName, formatKm } from "@/lib/compute";
import { sortComponentsByName, systemForCategory, type ComponentPosition } from "@/lib/compute";
import { groupInt, groupedChange, intText } from "@/lib/number-input";
import { FLUIDS, POSITIONED_CATEGORIES } from "@/lib/types";
import { PositionPicker } from "./position-picker";
import { tr } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import type { Condition, InstalledPart, MaintenanceEvent, MaintenanceType, Vehicle } from "@/lib/types";

type Props = {
  open: boolean;
  onClose: () => void;
  vehicle: Vehicle;
  defaultSystemId?: string; // system preset for "+ New component"
  defaultComponentId?: string; // open for this existing component, e.g. from its panel
  defaultType?: MaintenanceType;
  // Previous record to copy cost, currency and notes from; date and mileage stay today's.
  template?: MaintenanceEvent;
  // A recorded event whose type or component is being changed: every field
  // starts from it, and saving puts the new record in its place.
  replacing?: MaintenanceEvent;
};

import {
  CONDITIONS,
  conditionLabel,
  CostFields,
  type Errors,
  FLUID,
  NEW,
  NotesField,
  RecordDateField,
  ResourceFields,
  TYPES,
  RepeatSummary,
  errorAttrs,
  formatLongDate,
  hasSameDayRecord,
  minorToText,
  resourceLine,
  toNumber,
  today,
} from "./add-event-parts";
import { deleteEffect, installsPart } from "@/lib/records";

export default function AddEventDialog({
  open,
  onClose,
  vehicle,
  defaultSystemId,
  defaultComponentId,
  defaultType = "replacement",
  template,
  replacing,
}: Props) {
  const titleId = useId();
  const t = useT();
  const dialogRef = useRef<HTMLDivElement>(null);
  const typeRef = useRef<HTMLSelectElement>(null);
  const componentRef = useRef<HTMLSelectElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const costRef = useRef<HTMLInputElement>(null);
  const additionalRef = useRef<HTMLDetailsElement>(null);
  const resourceRef = useRef<HTMLDetailsElement>(null);
  const submittingRef = useRef(false);
  const systems = useCarGarage((st) => st.systems);
  const components = useCarGarage((st) => st.components);
  const installedParts = useCarGarage((st) => st.installedParts);
  const allEvents = useCarGarage((st) => st.events);
  const inspections = useCarGarage((st) => st.inspections);
  // The record being replaced doesn't count against itself ("уже есть").
  const events = useMemo(
    () => (replacing ? allEvents.filter((e) => e.id !== replacing.id) : allEvents),
    [allEvents, replacing],
  );
  const garageStore = useGarageStore();
  const addRecord = useCarGarage((st) => st.addRecord);
  const updateMileage = useCarGarage((st) => st.updateMileage);
  const deleteEvent = useCarGarage((st) => st.deleteEvent);
  const startComponentId = replacing?.componentIds[0] ?? defaultComponentId;

  const vehicleSystems = useMemo(
    () => systems.filter((x) => x.vehicleId === vehicle.id && !x.isArchived).sort((a, b) => a.sortOrder - b.sortOrder),
    [systems, vehicle.id],
  );
  const vehicleComponents = useMemo(
    () => components.filter((c) => c.vehicleId === vehicle.id && !c.isArchived),
    [components, vehicle.id],
  );

  const [type, setType] = useState<MaintenanceType>(replacing?.type ?? defaultType);
  const [pick, setPick] = useState(
    startComponentId ?? "",
  );
  const [name, setName] = useState("");
  const [systemId, setSystemId] = useState(defaultSystemId ?? vehicleSystems[0]?.id ?? "");
  const [position, setPosition] = useState<ComponentPosition>({});
  const [date, setDate] = useState(replacing ? replacing.date.slice(0, 10) : today());
  const [mileage, setMileage] = useState(intText(replacing ? replacing.mileageKm : vehicle.currentMileageKm));
  const templateCost = minorToText(template?.costMinorUnits);
  const templateNotes = template?.notes ?? "";
  const [cost, setCost] = useState(replacing ? minorToText(replacing.costMinorUnits) : templateCost);
  const [currency, setCurrency] = useState((replacing ?? template)?.currency ?? "RUB");
  const [lifeKmDraft, setLifeKm] = useState<string | null>(null);
  const [lifeDaysDraft, setLifeDays] = useState<string | null>(null);
  // An inspection being replaced keeps its verdict, found the way deleteEvent finds it.
  const [condition, setCondition] = useState<Condition | "">(() => {
    if (replacing?.type !== "inspection") return "";
    const found = inspections.find(
      (i) =>
        replacing.componentIds.includes(i.componentId) &&
        i.date === replacing.date &&
        i.mileageKm === replacing.mileageKm,
    );
    return found?.condition ?? "";
  });
  const [notes, setNotes] = useState(replacing ? (replacing.notes ?? "") : templateNotes);
  // Repeat mode hides the settled fields (type, component, resource) until asked.
  const [expanded, setExpanded] = useState(!template);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const unit = t.common.kmUnit;
  const isNote = type === "observation";
  const isInspection = type === "inspection";
  const isFluid = type === "fluid_service";
  const installs = installsPart(type);
  const isNew = !isNote && !isFluid && pick === NEW;
  const fluidComponent = (key: string) => vehicleComponents.find((c) => c.fluid === key);
  // Fluids come only from the catalog: they are topped up, replaced or inspected, never repaired or bought.
  const noFluids = type === "repair" || type === "purchase";
  const choices = vehicleComponents.filter((c) => (isFluid ? !!c.fluid : noFluids ? !c.fluid : true));
  const missingFluids = isNote || noFluids ? [] : FLUIDS.filter((f) => !fluidComponent(f.key));
  const pickedFluid = missingFluids.find((f) => FLUID + f.key === pick);
  const fluidSystem = pickedFluid ? systemForCategory(vehicleSystems, pickedFluid.category) : undefined;
  const selected = isNew ? undefined : choices.find((c) => c.id === pick);
  const pickValue = selected ? selected.id : isNew || pickedFluid ? pick : "";
  const canAddComponent = !isNote && !isFluid && vehicleSystems.length > 0;
  // Edits use the recorded part's interval. A new replacement can inherit the active part's interval.
  const intervalSource = replacing?.installedPartId && selected?.id === startComponentId
    ? installedParts.find((part) => part.id === replacing.installedPartId)
    : type === "replacement" && selected ? findActiveInstalledPart(selected.id, installedParts) : undefined;
  const lifeKm = lifeKmDraft ?? intText(intervalSource?.expectedLifeKm || undefined);
  const lifeDays = lifeDaysDraft ?? String(intervalSource?.expectedLifeDays || "");
  const confirmDismiss = useConfirmClose(
    [type, pick, name, systemId, position, date, mileage, cost, currency, lifeKm, lifeDays, condition, notes],
  );
  // Repeating a job, the price is the one thing to judge, so focus starts there.
  const { overlayClick, trapTab, stacked, dismiss, close, animateClose } = useModal(open, onClose, dialogRef, {
    initialFocus: template ? costRef : typeRef,
    confirmDismiss,
  });
  // Fields come and go with the record type; the dialog eases to fit them.
  useFormMotion(dialogRef);

  if (!open) return null;

  // A record above the car's mileage means the car's reading is stale: saving raises it.
  const enteredKm = mileage.trim() ? toNumber(mileage) : NaN;
  const raisesMileage = Number.isSafeInteger(enteredKm) && enteredKm >= 0
    && (vehicle.currentMileageKm === undefined || enteredKm > vehicle.currentMileageKm);
  const expectedLifeKm = installs && lifeKm.trim() ? toNumber(lifeKm) : undefined;
  const expectedLifeDays = installs && lifeDays.trim() ? toNumber(lifeDays) : undefined;
  const newSystem = vehicleSystems.find((x) => x.id === systemId);
  const positioned = isNew && !!newSystem && POSITIONED_CATEGORIES.includes(newSystem.category);
  const newPosition = positioned ? position : {};
  const duplicate = isNew ? findComponentByName(vehicleComponents, name, undefined, newPosition) : undefined;
  // The template only speaks for the same job on the same component.
  const repeat = !!template && type === "replacement" && !!selected && selected.id === defaultComponentId;
  const compact = repeat && !expanded;
  const costCarried = repeat && templateCost !== "" && cost === templateCost;
  const notesCarried = repeat && templateNotes.trim() !== "" && notes === templateNotes;
  const resourceSummary = resourceLine(expectedLifeKm, expectedLifeDays);
  const additionalSummary = isNote && mileage.trim() ? formatKm(toNumber(mileage)) : t.records.additionalOptional;
  const titleDescription = replacing
    ? replacedLine(replacing, installs, installedParts)
    : repeat && template ? t.records.repeatSubtitle(formatLongDate(template.date)) : undefined;

  const groups = vehicleSystems
    .map((sys) => ({ sys, items: sortComponentsByName(choices.filter((c) => c.systemId === sys.id)) }))
    .filter((g) => g.items.length > 0);

  // Leaving the templated job: values copied from it no longer apply.
  function leaveTemplate() {
    if (!template) return;
    if (cost === templateCost) setCost("");
    if (notes === templateNotes) setNotes("");
  }

  function chooseType(value: MaintenanceType) {
    setType(value);
    setErrors({});
    setFormError(null);
    if (value !== "replacement") leaveTemplate();
  }

  function chooseComponent(value: string) {
    if (value !== defaultComponentId) leaveTemplate();
    setPick(value);
    setErrors((e) => ({ ...e, component: undefined, name: undefined, lifeKm: undefined, lifeDays: undefined }));
    setLifeKm(null);
    setLifeDays(null);
  }

  function validate(): Errors {
    const e: Errors = {};
    if (isNew) {
      if (!name.trim()) e.name = t.records.err.name;
      else if (findComponentByName(vehicleComponents, name, systemId, newPosition)) {
        e.name = t.records.err.duplicateComponent;
      }
      if (!systemId) e.system = t.records.err.system;
    } else if (pickedFluid && !fluidSystem) {
      e.component = t.records.err.noSystems;
    } else if (!isNote && !selected && !pickedFluid) {
      e.component = isFluid ? t.records.err.fluid : t.records.err.component;
    }
    if (!date) e.date = t.records.err.date;
    else if (date > today()) e.date = t.records.err.dateFuture;
    if (mileage.trim()) {
      const n = toNumber(mileage);
      if (!Number.isFinite(n) || n < 0) {
        e.mileage = t.common.mileageDigits;
      }
    } else if (!isNote) {
      e.mileage = t.records.err.mileage;
    }
    if (cost.trim()) {
      const n = toNumber(cost);
      if (!Number.isFinite(n) || n < 0) e.cost = t.records.err.costNegative;
    }
    if (expectedLifeKm !== undefined && (!Number.isFinite(expectedLifeKm) || expectedLifeKm <= 0)) {
      e.lifeKm = t.records.err.lifePositive;
    }
    if (expectedLifeDays !== undefined && (!Number.isFinite(expectedLifeDays) || expectedLifeDays <= 0)) {
      e.lifeDays = t.records.err.lifePositive;
    }
    if (isNote && !notes.trim()) e.notes = t.records.err.noteText;
    return e;
  }

  function showRepeatFields() {
    setExpanded(true);
    requestAnimationFrame(() => typeRef.current?.focus());
  }

  function toggleNewComponent() {
    chooseComponent(isNew ? "" : NEW);
    requestAnimationFrame(() => (isNew ? componentRef : nameRef).current?.focus());
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submittingRef.current) return;
    const next = validate();
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length !== 0) {
      if (isNote && (next.mileage || next.cost)) {
        if (additionalRef.current) additionalRef.current.open = true;
      }
      if (next.lifeKm || next.lifeDays) {
        setExpanded(true);
      }
      const form = e.currentTarget;
      requestAnimationFrame(() => {
        if ((next.lifeKm || next.lifeDays) && resourceRef.current) resourceRef.current.open = true;
        form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    const costMinor = cost.trim() ? Math.round(toNumber(cost) * 100) : undefined;
    // Replacing: the old record goes first (undoing what it did to the parts),
    // then the new one is added. If the new one is refused, the garage is put
    // back exactly as it was, so a failed save never loses the old record.
    const snapshot = garageStore.getState();
    const mayOfferPush = garageStore === useGarage && !vehicle.isDemo && !hasReplacementIntervals(snapshot)
      && (expectedLifeKm !== undefined || expectedLifeDays !== undefined);
    const before = replacing ? snapshot : undefined;
    if (replacing) deleteEvent(replacing.id);
    const result = addRecord({
      vehicleId: vehicle.id,
      type,
      date,
      mileageKm: mileage.trim() ? toNumber(mileage) : undefined,
      componentId: selected?.id,
      newComponent: isNew
        ? { name: name.trim(), systemId, ...newPosition }
        : pickedFluid && fluidSystem
          ? { name: t.common.fluidName[pickedFluid.key], systemId: fluidSystem.id, fluid: pickedFluid.key }
          : undefined,
      costMinorUnits: costMinor,
      currency: costMinor !== undefined ? currency : undefined,
      notes,
      resource: expectedLifeKm !== undefined || expectedLifeDays !== undefined
        ? { expectedLifeKm, expectedLifeDays }
        : undefined,
      condition: type === "inspection" && condition ? condition : undefined,
    });
    if (!result.ok) {
      if (before) {
        const { vehicles, systems, components, installedParts, events, mileageHistory, inspections, reminders } = before;
        garageStore.setState({ vehicles, systems, components, installedParts, events, mileageHistory, inspections, reminders });
      }
      setFormError(result.error);
      submittingRef.current = false;
      setSubmitting(false);
      return;
    }
    if (raisesMileage) {
      updateMileage(vehicle.id, enteredKm, "service", date === today() ? undefined : new Date(`${date}T12:00:00`).toISOString());
    }
    if (mayOfferPush && hasReplacementIntervals(garageStore.getState())) {
      animateClose(() => { onClose(); offerPushAfterFirstInterval(); });
    } else close();
  }

  const componentField = (
    <div className={s.field}>
      <div className={s.label}>
        {isNew
          ? <span>{t.records.newComponentTitle}</span>
          : <label htmlFor="ar-component">{t.records.componentQuestion[type]}</label>}
        {canAddComponent && (!isNew || groups.length > 0 || missingFluids.length > 0) && (
          <button type="button" className={`${s.linkBtn} ${s.componentAction}`} onClick={toggleNewComponent}>
            {isNew ? t.records.pickExistingComponent : t.records.newComponent}
          </button>
        )}
      </div>
      {!isNew && (
        <select
          id="ar-component"
          ref={componentRef}
          className={`${s.select} ${errors.component ? s.invalid : ""}`}
          {...errorAttrs("ar-component", errors.component)}
          value={pickValue}
          onChange={(e) => chooseComponent(e.target.value)}
        >
          <option value="">
            {isNote ? t.records.noComponent : isFluid ? t.records.chooseFluid : t.records.chooseComponent}
          </option>
          {isFluid
            ? FLUIDS.map((f) => {
                const c = fluidComponent(f.key);
                return c ? (
                  <option key={c.id} value={c.id}>{componentLabel(c)}</option>
                ) : (
                  <option key={f.key} value={FLUID + f.key}>{t.common.fluidName[f.key]}</option>
                );
              })
            : groups.map((g) => (
                <optgroup key={g.sys.id} label={g.sys.name}>
                  {g.items.map((c) => (
                    <option key={c.id} value={c.id}>{componentLabel(c)}</option>
                  ))}
                </optgroup>
              ))}
          {!isFluid && missingFluids.length > 0 && (
            <optgroup label={t.records.fluids}>
              {missingFluids.map((f) => (
                <option key={f.key} value={FLUID + f.key}>{t.common.fluidName[f.key]}</option>
              ))}
            </optgroup>
          )}
        </select>
      )}
      {errors.component && <span className={s.error} id="ar-component-error">{errors.component}</span>}
    </div>
  );
  const mileageField = (
    <div className={s.field}>
      <label className={s.label} htmlFor="ar-mileage">
        {t.records.mileage}
        {isNote && <span className={s.optional}>{t.common.optional}</span>}
      </label>
      <div className={s.suffixInput}>
        <input
          id="ar-mileage"
          type="text"
          inputMode="numeric"
          className={`${s.input} ${errors.mileage ? s.invalid : ""}`}
          {...errorAttrs("ar-mileage", errors.mileage)}
          value={mileage}
          onChange={groupedChange(groupInt, setMileage)}
          autoComplete="off"
        />
        <span className={s.suffix}>{unit}</span>
      </div>
      {errors.mileage
        ? <span className={s.error} id="ar-mileage-error">{errors.mileage}</span>
        : raisesMileage && <span className={s.hint}>{t.records.mileageWillUpdate(formatKm(enteredKm))}</span>}
    </div>
  );
  const costField = (
    <CostFields
      inputRef={costRef}
      cost={cost}
      currency={currency}
      onCostChange={setCost}
      onCurrencyChange={setCurrency}
      carried={costCarried}
      error={errors.cost}
    />
  );
  const notesField = (
    <NotesField
      isNote={isNote}
      value={notes}
      onChange={setNotes}
      carried={notesCarried}
      error={errors.notes}
    />
  );

  return (
    <div className={`${s.overlay} ${stacked ? s.stacked : ""}`} onClick={overlayClick} role="presentation">
      <div
        ref={dialogRef}
        className={`${s.dialog} ${s.addRecord}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={titleDescription ? `${titleId}-sub` : undefined}
        onKeyDown={(e) => trapTab(e, dialogRef.current)}
      >
        <div className={s.header}>
          <div className={s.titleGroup}>
            <h2 className={s.title} id={titleId}>
              {replacing
                ? t.records.editTitle
                : repeat && selected
                  ? t.records.repeatTitle(componentLabel(selected))
                  : t.records.addTitle}
            </h2>
            {titleDescription && <p className={s.subtitle} id={`${titleId}-sub`}>{titleDescription}</p>}
          </div>
          <button type="button" className={s.close} onClick={dismiss} aria-label={t.common.close}>
            <CloseIcon />
          </button>
        </div>

        <form className={s.form} onSubmit={onSubmit} noValidate>
          {compact ? (
            <RepeatSummary summary={resourceSummary ?? t.records.lifeNotTracked} onEdit={showRepeatFields} />
          ) : (
            <div className={s.field}>
              <label className={s.label} htmlFor="ar-type">{t.records.recordType}</label>
              <select
                id="ar-type"
                ref={typeRef}
                className={s.select}
                value={type}
                onChange={(e) => chooseType(e.target.value as MaintenanceType)}
              >
                {TYPES.map((v) => (
                  <option key={v} value={v}>{t.common.eventType[v]}</option>
                ))}
              </select>
            </div>

          )}
          {!compact && !isNote && componentField}

          {isNew ? (
            <div className={s.row}>
              <div className={s.field}>
                <label className={s.label} htmlFor="ar-name">{t.records.name}</label>
                <input
                  id="ar-name"
                  ref={nameRef}
                  className={`${s.input} ${errors.name ? s.invalid : ""}`}
                  {...errorAttrs("ar-name", errors.name)}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t.records.namePlaceholder}
                  autoComplete="off"
                />
                {errors.name && <span className={s.error} id="ar-name-error">{errors.name}</span>}
                {duplicate ? (
                  <span className={s.hint}>
                    {t.records.alreadyExists}
                    {duplicate.systemId !== systemId
                      ? t.records.alreadyExistsIn(vehicleSystems.find((x) => x.id === duplicate.systemId)?.name ?? "")
                      : ""}
                    .{" "}
                    <button
                      type="button"
                      className={s.linkBtn}
                      onClick={() => chooseComponent(duplicate.id)}
                    >
                      {t.records.pickIt}
                    </button>
                  </span>
                ) : null}
              </div>
              <div className={s.field}>
                <label className={s.label} htmlFor="ar-system">{t.records.vehicleSystem}</label>
                <select
                  id="ar-system"
                  className={`${s.select} ${errors.system ? s.invalid : ""}`}
                  {...errorAttrs("ar-system", errors.system)}
                  value={systemId}
                  onChange={(e) => setSystemId(e.target.value)}
                >
                  {vehicleSystems.map((sys) => (
                    <option key={sys.id} value={sys.id}>{sys.name}</option>
                  ))}
                </select>
                {errors.system && <span className={s.error} id="ar-system-error">{errors.system}</span>}
              </div>
            </div>
          ) : null}
          {positioned ? <PositionPicker value={position} onChange={setPosition} /> : null}

          {isInspection && (
            <div className={s.field}>
              <label className={s.label} htmlFor="ar-condition">
                {t.records.result} <span className={s.optional}>{t.common.optional}</span>
              </label>
              <select
                id="ar-condition"
                className={s.select}
                value={condition}
                onChange={(e) => setCondition(e.target.value as Condition | "")}
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>{conditionLabel(c)}</option>
                ))}
              </select>
            </div>
          )}
          {isNote && notesField}
          <div className={isNote ? undefined : s.recordDateRow}>
            <RecordDateField
              id="ar-date"
              value={date}
              onChange={setDate}
              error={errors.date}
              warning={!isNote && hasSameDayRecord(events, selected?.id, type, date) ? t.records.sameDayRecord : undefined}
            />
            {!isNote && mileageField}
          </div>
          {!isNote && costField}

          {installs && !compact ? (
            <details className={`${s.recordDisclosure} ${s.resourceDisclosure}`} ref={resourceRef} open={Boolean(replacing)}>
              <summary>
                <CalendarClockIcon className={s.resourceIcon} aria-hidden="true" />
                <span className={s.resourceHeading}>
                  <span>{t.records.nextReplacement}</span>
                  <small className={resourceSummary ? s.resourceValue : undefined}>
                    {resourceSummary ?? t.records.configureInterval}
                  </small>
                </span>
                <ChevronDownIcon className={s.disclosureChevron} aria-hidden="true" />
              </summary>
              <div className={s.disclosureFields}>
                <ResourceFields
                  lifeKm={lifeKm}
                  lifeDays={lifeDays}
                  onLifeKmChange={setLifeKm}
                  onLifeDaysChange={setLifeDays}
                  unit={unit}
                  errors={errors}
                />
              </div>
            </details>
          ) : null}
          {isNote ? (
            <details className={`${s.recordDisclosure} ${s.additionalDisclosure}`} ref={additionalRef}>
              <summary>
                <ChevronDownIcon className={s.disclosureChevron} aria-hidden="true" />
                <span>{t.records.additional}</span>
                <small>{additionalSummary}</small>
              </summary>
              <div className={s.disclosureFields}>
                {componentField}
                {mileageField}
                {costField}
              </div>
            </details>
          ) : (
            <details className={`${s.recordDisclosure} ${s.additionalDisclosure}`} open={Boolean(replacing?.notes?.trim() || templateNotes.trim())}>
              <summary>
                <ChevronDownIcon className={s.disclosureChevron} aria-hidden="true" />
                <span>{t.records.note}</span>
                {!notes.trim() && <small>{t.records.additionalOptional}</small>}
              </summary>
              <div className={s.disclosureFields}>{notesField}</div>
            </details>
          )}

          {formError && <span className={s.error} role="alert">{formError}</span>}

          <div className={s.footer} data-modal-footer>
            <button type="button" className={s.ghostBtn} onClick={dismiss}>
              {t.common.cancel}
            </button>
            <button type="submit" className={s.primary} disabled={submitting}>
              {t.records.submit[type]}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// What saving does to the record being changed. When the new record no longer
// installs a part, the old one's effect on the parts is spelled out, as on delete.
function replacedLine(event: MaintenanceEvent, installs: boolean, parts: InstalledPart[]): string {
  const base = tr().records.replacedLine(eventTypeLabel(event.type), formatLongDate(event.date));
  const effect = installs ? null : deleteEffect(event, parts);
  return effect ? `${base} ${effect}` : base;
}
