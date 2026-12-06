"use client";

import { useId } from "react";
import { CalendarClockIcon, ChevronDownIcon, PlusIcon } from "./icons";
import { componentLabel, formatKm } from "@/lib/compute";
import { formatDate } from "@/lib/i18n";
import { plans } from "@/lib/i18n/messages/plans";
import { useLocale } from "@/lib/i18n/react";
import type { Component, MaintenanceReminder } from "@/lib/types";
import s from "./planned-work.module.css";

type Props = {
  reminders: MaintenanceReminder[];
  components: Component[];
  readOnly: boolean;
  onAdd: () => void;
  onSelect: (id: string) => void;
};

export function PlanDue({ reminder }: { reminder: MaintenanceReminder }) {
  const text = plans[useLocale()];
  const day = reminder.dueAtDate?.slice(0, 10);
  const km = reminder.dueAtMileageKm;
  return (
    <>
      {day && <time dateTime={day}>{formatDate(day, { day: "numeric", month: "short", year: "numeric" })}</time>}
      {day && km !== undefined && " · "}
      {km !== undefined && formatKm(km)}
      {!day && km === undefined && text.noDate}
    </>
  );
}

export default function PlannedWork({ reminders, components, readOnly, onAdd, onSelect }: Props) {
  const headingId = useId();
  const text = plans[useLocale()];
  const active = reminders
    .filter((reminder) => reminder.status === "open")
    .sort((a, b) => (a.dueAtDate ?? "9999-12-31").localeCompare(b.dueAtDate ?? "9999-12-31")
      || (a.dueAtMileageKm ?? Number.MAX_SAFE_INTEGER) - (b.dueAtMileageKm ?? Number.MAX_SAFE_INTEGER));
  const closed = reminders
    .filter((reminder) => reminder.status !== "open")
    .sort((a, b) => (b.dueAtDate ?? "").localeCompare(a.dueAtDate ?? ""));

  function list(items: MaintenanceReminder[]) {
    return (
      <ul className={s.list}>
        {items.map((reminder) => {
          const part = components.find((component) => component.id === reminder.componentId);
          const status = reminder.status === "done" ? text.done : reminder.status === "dismissed" ? text.dismissed : null;
          return (
            <li key={reminder.id}>
              <button type="button" className={s.row} onClick={() => onSelect(reminder.id)}>
                <CalendarClockIcon className={s.calendar} />
                <span className={s.summary}>
                  <strong className={s.name}>{reminder.title}</strong>
                  <span className={s.meta}>
                    <PlanDue reminder={reminder} />
                    {part && ` · ${componentLabel(part)}`}
                    {status && ` · ${status}`}
                  </span>
                </span>
                <ChevronDownIcon className={s.arrow} />
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  if (readOnly && reminders.length === 0) return null;
  return (
    <section className={s.card} id="planned-work" aria-labelledby={headingId}>
      <div className={s.header}>
        <h2 className={s.heading} id={headingId}>{text.heading}</h2>
        {!readOnly && (
          <button type="button" className={s.add} onClick={onAdd} data-press-feedback>
            <PlusIcon /> {text.add}
          </button>
        )}
      </div>
      {active.length ? list(active) : <p className={s.empty}>{text.empty}</p>}
      {closed.length > 0 && (
        <details className={s.closed}>
          <summary>{text.closed}<ChevronDownIcon /></summary>
          {list(closed)}
        </details>
      )}
    </section>
  );
}
