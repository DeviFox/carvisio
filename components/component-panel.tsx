"use client";

import { FormEvent, useEffect, useId, useRef, useState } from "react";
import d from "./dialog.module.css";
import s from "./component-panel.module.css";
import StatusPill from "./status-pill";
import { CloseIcon, PencilIcon, PlusIcon } from "./icons";
import ContextTip from "./context-tip";
import HistoryRow from "./history-row";
import { DaysInput } from "./add-event-parts";
import { ComponentPositionField, PositionBadge } from "./position-picker";
import { useModal } from "@/lib/use-modal";
import { groupInt, groupedChange, intText } from "@/lib/number-input";
import { useCarGarage, useGarage, useGarageStore } from "@/lib/store";
import { hasReplacementIntervals, offerPushAfterFirstInterval } from "@/lib/push-offer";
import { componentDeleteEffect } from "@/lib/records";
import {
  eventTypeLabel,
  formatDuration,
  formatKm,
  formatMoney,
  resourceSummary,
  resourceUsage,
  sortEventsByDateDesc,
  statusFromCondition,
} from "@/lib/compute";
import { POSITIONED_CATEGORIES } from "@/lib/types";
import { formatDate as formatLocalDate } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import type { ComponentInspection, MaintenanceEvent, MaintenanceType, Vehicle } from "@/lib/types";
import type { ComponentRow } from "./system-list";

type Props = {
  row: ComponentRow;
  vehicle: Vehicle;
  events: MaintenanceEvent[];
  inspection?: ComponentInspection;
  onClose: () => void;
  // template — a previous record to prefill the form from.
  onAddRecord?: (type: MaintenanceType, template?: MaintenanceEvent) => void;
  onOpenEvent: (event: MaintenanceEvent) => void;
};

const formatDate = (iso: string) =>
  formatLocalDate(iso.slice(0, 10), { day: "numeric", month: "short", year: "numeric" });

export default function ComponentPanel({
  row,
  vehicle,
  events,
  inspection,
  onClose,
  onAddRecord,
  onOpenEvent,
}: Props) {
  const titleId = useId();
  const t = useT();
  const panelRef = useRef<HTMLDivElement>(null);
  // Focus lands on the sheet itself, so opening it doesn't ring the close button.
  const { overlayClick, trapTab, close, animateClose } = useModal(true, onClose, panelRef);
  const [editingLife, setEditingLife] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  const deleteComponent = useCarGarage((st) => st.deleteComponent);
  // Land on the safe choice, so a stray Enter doesn't delete.
  useEffect(() => {
    if (confirmingDelete) cancelDeleteRef.current?.focus();
  }, [confirmingDelete]);

  const { component, system, part, resource, status } = row;
  const usage = resourceUsage(resource);
  const history = sortEventsByDateDesc(events.filter((e) => e.componentIds.includes(component.id)));
  const inspectionStatus = inspection ? statusFromCondition(inspection.condition) : null;
  // What a first record for this component naturally is.
  const firstRecord: MaintenanceType = component.kind === "inspectable" ? "inspection" : "replacement";
  const lifeMissing = resource.kind === "unknown" && resource.reason === "no_expected_life";
  // The last replacement is the template: same part, likely same shop and price.
  const lastReplacement = history.find((e) => e.type === "replacement");
  const deleteNote = componentDeleteEffect(component.id, events);

  return (
    <div className={s.overlay} onClick={overlayClick} role="presentation">
      <div
        ref={panelRef}
        className={s.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(e) => trapTab(e, panelRef.current)}
      >
        <header className={s.header}>
          <div className={s.titleGroup}>
            {onAddRecord ? (
              <EditableTitle id={titleId} componentId={component.id} name={component.name} />
            ) : (
              <h2 className={s.title} id={titleId}>{component.name}</h2>
            )}
            <p className={s.subtitle}>{system.name}</p>
            {POSITIONED_CATEGORIES.includes(system.category) && !component.fluid && (
              onAddRecord ? <ComponentPositionField component={component} /> : <PositionBadge value={component} />
            )}
          </div>
          <button type="button" className={d.close} onClick={close} aria-label={t.common.close}>
            <CloseIcon />
          </button>
        </header>

        <section className={s.section} aria-label={t.car.serviceLife}>
          {status.label !== "unknown" || resource.kind === "known" ? (
            <div className={s.statusRow}>
              {status.label !== "unknown" ? <StatusPill label={status.label} text={status.text} /> : null}
              {resource.kind === "known" ? (
                <span className={`${s.summary} ${resource.overdue ? s.summaryOver : ""} numeric`}>
                  {resourceSummary(resource)}
                </span>
              ) : null}
            </div>
          ) : null}

          {usage ? (
            <>
              <div className={`${s.bar} ${usage.pastDue ? s.barOver : ""}`} aria-hidden="true">
                {usage.pastDue ? null : (
                  <div
                    className={`${s.fill} ${s[`fill-${usage.label}`]}`}
                    style={{ width: `${usage.percent}%` }}
                  />
                )}
              </div>
              {usage.pastDue ? null : (
                <p className={`${s.resourceUsed} numeric`}>{t.car.resourceUsed(usage.percent)}</p>
              )}
            </>
          ) : (
            <p className={s.empty}>
              {lifeMissing
                ? t.car.lifeMissing
                : resource.kind === "unknown" && resource.reason === "no_current_mileage"
                  ? t.car.carMileageMissing
                  : part
                  ? t.car.installUnknown
                  : component.kind === "inspectable"
                    ? t.car.inspectOnly
                    : t.car.noReplacement}
            </p>
          )}

          {part ? (
            <dl className={s.facts}>
              <div>
                <dt>{t.car.installed}</dt>
                <dd className="numeric">
                  {[
                    part.installedAtDate ? formatDate(part.installedAtDate) : null,
                    part.installedAtMileageKm !== undefined ? formatKm(part.installedAtMileageKm) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </dd>
              </div>
              <div>
                <dt>{t.car.serviceLife}</dt>
                <dd className="numeric">
                  {[
                    part.expectedLifeKm ? formatKm(part.expectedLifeKm) : null,
                    part.expectedLifeDays ? formatDuration(part.expectedLifeDays) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || t.car.notSetLower}
                </dd>
              </div>
              {resource.kind === "known" ? (
                <div>
                  <dt>{t.car.elapsed}</dt>
                  <dd className="numeric">
                    {[
                      resource.drivenKm !== undefined ? formatKm(resource.drivenKm) : null,
                      resource.elapsedDays !== undefined ? formatDuration(resource.elapsedDays) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}

          {onAddRecord && part && (editingLife || lifeMissing) ? (
            <LifeForm
              partId={part.id}
              initialKm={part.expectedLifeKm}
              initialDays={part.expectedLifeDays}
              unit={t.common.kmUnit}
              onDone={() => setEditingLife(false)}
              onCancel={editingLife ? () => setEditingLife(false) : undefined}
            />
          ) : onAddRecord && part ? (
            <button type="button" className={s.linkBtn} onClick={() => setEditingLife(true)}>
              {t.car.editLife}
            </button>
          ) : null}
        </section>

        {inspection ? (
          <section className={s.section} aria-labelledby={`${titleId}-insp`}>
            <h3 className={s.sectionTitle} id={`${titleId}-insp`}>{t.car.lastInspection}</h3>
            <div className={s.inspection}>
              <span className="numeric">{formatDate(inspection.date)}</span>
              {inspectionStatus ? (
                <StatusPill label={inspectionStatus.label} text={inspectionStatus.text} size="sm" />
              ) : null}
            </div>
            {inspection.notes ? <p className={s.note}>{inspection.notes}</p> : null}
          </section>
        ) : null}

        <section className={s.section} aria-labelledby={`${titleId}-hist`}>
          <h3 className={s.sectionTitle} id={`${titleId}-hist`}>
            {t.car.history}
            <span className={`${s.count} mono numeric`}>{history.length}</span>
          </h3>
          {history.length === 0 ? (
            <p className={s.empty}>{t.car.noRecords}</p>
          ) : (
            <ol className={s.history}>
              {history.map((e) => (
                <li key={e.id} className={s.eventItem}>
                  <HistoryRow className={s.event} onOpen={() => onOpenEvent(e)}>
                    <div className={s.eventHead}>
                      <span className={s.eventType}>{eventTypeLabel(e.type)}</span>
                      <span className={`${s.eventDate} numeric`}>{formatDate(e.date)}</span>
                    </div>
                    <div className={`${s.eventMeta} numeric`}>
                      {[
                        e.mileageKm !== undefined ? formatKm(e.mileageKm) : null,
                        e.costMinorUnits !== undefined ? formatMoney(e.costMinorUnits, e.currency) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                    {e.notes ? <p className={s.note}>{e.notes}</p> : null}
                  </HistoryRow>
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Removing a part is rare and final: a quiet link at the end of the
            sheet, away from the thumb's path to the primary actions below. */}
        {onAddRecord && !confirmingDelete && (
          <button type="button" className={d.deleteLink} onClick={() => setConfirmingDelete(true)}>
            {t.car.deletePart}
          </button>
        )}

        {onAddRecord && (
          <footer className={s.footer} data-modal-footer>
            {confirmingDelete ? (
              <div
                className={`${d.deleteConfirm} ${s.confirm}`}
                role="alertdialog"
                aria-labelledby={`${titleId}-del`}
                aria-describedby={`${titleId}-del-desc`}
              >
                <p id={`${titleId}-del`} className={d.deleteTitle}>{t.car.deleteNamed(component.name)}</p>
                <p id={`${titleId}-del-desc`} className={d.deleteText}>
                  {deleteNote ? `${deleteNote} ` : ""}{t.records.cannotUndo}
                </p>
                <div className={d.deleteActions}>
                  <button
                    ref={cancelDeleteRef}
                    type="button"
                    className={d.ghostBtn}
                    onClick={() => setConfirmingDelete(false)}
                  >
                    {t.records.keep}
                  </button>
                  <button
                    type="button"
                    className={d.dangerBtn}
                    onClick={() => animateClose(() => {
                      onClose();
                      deleteComponent(component.id);
                    })}
                  >
                    {t.car.deletePart}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {lastReplacement && <ContextTip topic="repeat" />}
                <div className={s.footerActions}>
                  {lastReplacement ? (
                    <button
                      type="button"
                      className={d.ghostBtn}
                      onClick={() => onAddRecord("replacement", lastReplacement)}
                    >
                      {t.car.repeatReplacement}
                    </button>
                  ) : null}
                  <button type="button" className={d.primary} onClick={() => onAddRecord(firstRecord)}>
                    <PlusIcon />
                    {t.car.addRecord}
                  </button>
                </div>
              </>
            )}
          </footer>
        )}
      </div>
    </div>
  );
}

// The name is the title; clicking it turns it into a field. Enter or leaving
// the field saves, Escape puts the old name back without closing the panel.
function EditableTitle({ id, componentId, name }: { id: string; componentId: string; name: string }) {
  const t = useT();
  const renameComponent = useCarGarage((st) => st.renameComponent);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleBtnRef = useRef<HTMLButtonElement>(null);

  // Set once Enter/Escape has decided, so the blur from unmounting is ignored.
  const settledRef = useRef(false);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  function start() {
    settledRef.current = false;
    setValue(name);
    setError(null);
    setEditing(true);
  }

  function close() {
    setEditing(false);
    setError(null);
  }

  // Keyboard path: decide, then hand focus back to the title.
  function finish(save: boolean) {
    if (save) {
      const err = renameComponent(componentId, value);
      if (err) {
        setError(err);
        return;
      }
    }
    settledRef.current = true;
    close();
    requestAnimationFrame(() => titleBtnRef.current?.focus());
  }

  if (!editing) {
    return (
      <h2 className={s.title} id={id}>
        <button ref={titleBtnRef} type="button" className={s.titleBtn} onClick={start} title={t.car.rename}>
          {name}
          <PencilIcon className={s.titlePencil} width={16} height={16} />
        </button>
      </h2>
    );
  }

  return (
    <div className={s.renameField}>
      <h2 className="sr-only" id={id}>{name}</h2>
      <input
        ref={inputRef}
        className={`${d.input} ${s.renameInput} fieldLarge ${error ? d.invalid : ""}`}
        aria-label={t.car.partName}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-rename-error` : undefined}
        maxLength={80}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          if (error) setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            finish(true);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            finish(false);
          }
        }}
        onBlur={() => {
          if (settledRef.current) return;
          // Clicking away from an emptied field means "never mind".
          if (!value.trim()) {
            close();
            return;
          }
          // A bad name stays in the field with its error rather than being lost.
          const err = renameComponent(componentId, value);
          if (err) setError(err);
          else close();
        }}
      />
      {error ? (
        <span className={d.error} id={`${id}-rename-error`} role="alert">{error}</span>
      ) : null}
    </div>
  );
}

type LifeFormProps = {
  partId: string;
  initialKm?: number;
  initialDays?: number;
  unit: string;
  onDone: () => void;
  onCancel?: () => void;
};

function LifeForm({ partId, initialKm, initialDays, unit, onDone, onCancel }: LifeFormProps) {
  const garageStore = useGarageStore();
  const t = useT();
  const updateInstalledPart = useCarGarage((st) => st.updateInstalledPart);
  const [km, setKm] = useState(initialKm ? intText(initialKm) : "");
  const [days, setDays] = useState(initialDays ? String(initialDays) : "");
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const kmNum = km.trim() ? Number(km.replace(/\s/g, "")) : undefined;
    const daysNum = days.trim() ? Number(days) : undefined;
    if (kmNum === undefined && daysNum === undefined) {
      setError(t.car.setOne);
      return;
    }
    if ((kmNum !== undefined && !(kmNum > 0)) || (daysNum !== undefined && !(daysNum > 0))) {
      setError(t.records.err.lifePositive);
      return;
    }
    const mayOfferPush = garageStore === useGarage && !hasReplacementIntervals(garageStore.getState());
    updateInstalledPart(partId, { expectedLifeKm: kmNum, expectedLifeDays: daysNum });
    onDone();
    if (mayOfferPush && hasReplacementIntervals(garageStore.getState())) offerPushAfterFirstInterval();
  }

  return (
    <form className={s.lifeForm} onSubmit={onSubmit} noValidate>
      <div className={d.row}>
        <div className={d.field}>
          <label className={d.label} htmlFor={`${partId}-km`}>{t.car.byMileage}</label>
          <div className={d.suffixInput}>
            <input
              id={`${partId}-km`}
              className={`${d.input} ${error ? d.invalid : ""}`}
              inputMode="numeric"
              autoComplete="off"
              value={km}
              onChange={groupedChange(groupInt, setKm)}
            />
            <span className={d.suffix}>{unit}</span>
          </div>
        </div>
        <div className={d.field}>
          <label className={d.label} htmlFor={`${partId}-days`}>{t.car.byTime}</label>
          <DaysInput id={`${partId}-days`} value={days} onChange={setDays} invalid={Boolean(error)} />
        </div>
      </div>
      {error ? <span className={d.error} role="alert">{error}</span> : null}
      <div className={s.lifeActions}>
        {onCancel ? (
          <button type="button" className={d.ghostBtn} onClick={onCancel}>{t.common.cancel}</button>
        ) : null}
        <button type="submit" className={d.ghostBtn}>{t.car.saveLife}</button>
      </div>
    </form>
  );
}
