"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import s from "./report-panel.module.css";
import ReportSheet, { isReportDay, reportEvents, type ReportData, type ReportRange } from "./report-sheet";
import { ArrowLeftIcon, CheckIcon, ChevronDownIcon, ExportIcon, NewsIcon } from "./icons";
import { bodyTypeLabel, costTotals, formatMoney, fuelLabel } from "@/lib/compute";
import type { Vehicle } from "@/lib/types";
import { useT } from "@/lib/i18n/react";

type Props = {
  vehicle: Vehicle;
  data: ReportData;
  step: "settings" | "preview";
  previewOnly: boolean;
  onPreview: () => void;
  onBack: () => void;
  rememberOptions?: boolean;
};

type Options = { costs: boolean; status: boolean; notes: boolean; period: "all" | "custom"; range: ReportRange };
const OPTIONS_KEY = "carvisio.report.options";
const A4_WIDTH = 210 * 96 / 25.4;

function initialOptions(today: Date, rememberOptions: boolean): Options {
  const end = new Date(0);
  end.setUTCFullYear(today.getFullYear(), today.getMonth(), today.getDate());
  const todayDay = end.toISOString().slice(0, 10);
  const defaults: Options = {
    costs: true, status: true, notes: true, period: "all",
    range: { start: `${todayDay.slice(0, 4)}-01-01`, end: todayDay },
  };
  if (!rememberOptions) return defaults;
  try {
    const raw = localStorage.getItem(OPTIONS_KEY);
    const saved = raw ? JSON.parse(raw) as Partial<Omit<Options, "period"> & { period: string }> : null;
    if (!saved) return defaults;

    // Keep reports that used a rolling preset scoped to the same calendar days.
    const months = saved.period === "year" ? 12 : saved.period === "sixMonths" ? 6 : 0;
    let range = defaults.range;
    if (months) {
      const start = new Date(end);
      start.setUTCMonth(end.getUTCMonth() - months + 1, 0);
      start.setUTCDate(Math.min(end.getUTCDate(), start.getUTCDate()));
      range = { start: start.toISOString().slice(0, 10), end: todayDay };
    } else if (typeof saved.range?.start === "string" && typeof saved.range.end === "string") {
      range = saved.range;
    }

    return {
      costs: saved.costs !== false,
      status: saved.status !== false,
      notes: saved.notes !== false,
      period: months || saved.period === "custom" ? "custom" : "all",
      range,
    };
  } catch {
    return defaults;
  }
}

export default function ReportPanel({ vehicle, data, step, previewOnly, onPreview, onBack, rememberOptions = true }: Props) {
  const { report: text } = useT();
  const heading = useRef<HTMLHeadingElement>(null);
  const paperViewport = useRef<HTMLDivElement>(null);
  const [today] = useState(() => new Date());
  const [options, setOptions] = useState(() => initialOptions(today, rememberOptions));
  const [fitScale, setFitScale] = useState(1);
  const [actualSize, setActualSize] = useState(false);

  function setOption<K extends keyof Options>(key: K, value: Options[K]) {
    const next = { ...options, [key]: value };
    setOptions(next);
    if (!rememberOptions) return;
    try {
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(next));
    } catch {
      // The report remains usable when storage is unavailable.
    }
  }

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  useLayoutEffect(() => {
    const viewport = paperViewport.current;
    if (!viewport) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (width > 0) setFitScale(Math.min(1, width / A4_WIDTH));
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const before = document.title;
    document.title = text.docTitle(vehicle.name);
    return () => { document.title = before; };
  }, [vehicle.name, text]);

  const range = options.period === "custom" ? options.range : undefined;
  const startValid = !range || isReportDay(range.start);
  const endValid = !range || isReportDay(range.end);
  const reversed = !!range && startValid && endValid && range.start > range.end;
  const rangeError = !startValid || !endValid ? text.periodMissing : reversed ? text.periodReversed : undefined;
  const events = rangeError ? [] : reportEvents(vehicle.id, data.events, range);
  const totals = options.costs ? costTotals(events) : [];
  const meta = [vehicle.year, fuelLabel(vehicle.fuelType), vehicle.engine, bodyTypeLabel(vehicle.bodyType)]
    .filter(Boolean)
    .join(" · ");
  const sheetProps = {
    vehicle, data, today, range,
    showCosts: options.costs, showStatus: options.status, showNotes: options.notes,
  };
  const toggles = [
    { key: "costs", label: text.optCosts },
    { key: "status", label: text.optStatus },
    { key: "notes", label: text.optNotes },
  ] as const;
  const saveButton = (
    <button type="button" className={s.printBtn} data-press-feedback disabled={!!rangeError} onClick={() => window.print()}>
      <ExportIcon />
      {text.savePdf}
    </button>
  );

  return (
    <main className={`${s.screen} ${previewOnly ? s.previewOnly : ""}`} aria-labelledby="report-panel-title">
      <header className={s.header}>
        <button type="button" className={s.back} onClick={onBack} aria-label={step === "preview" ? text.previewBack : text.back}>
          <ArrowLeftIcon />
        </button>
        <div className={s.headerText}>
          <h1 className={s.title} id="report-panel-title" ref={heading} tabIndex={-1}>
            {previewOnly ? text.preview : text.title}
          </h1>
          <p className={s.headerCar}>{[vehicle.name, vehicle.year].filter(Boolean).join(" · ")}</p>
        </div>
        <div className={s.desktopSave}>{saveButton}</div>
      </header>

      <div className={s.workspace}>
        <section className={s.settings} aria-labelledby="report-options-title">
          <div className={s.carIdentity}>
            <p className={s.carName}>{vehicle.name}</p>
            {meta ? <p className={s.carMeta}>{meta}</p> : null}
          </div>

          <div className={s.options}>
            <h2 className={s.sectionTitle} id="report-options-title">{text.contents}</h2>
            <div className={s.required}>
              <h3 className={s.subheading}>{text.required}</h3>
              <ul>
                <li><CheckIcon />{text.vehicleDetails}</li>
                <li><CheckIcon />{text.history}</li>
              </ul>
            </div>

            <div className={s.period}>
              <label className={s.subheading} htmlFor="report-period">{text.period}</label>
              <div className={s.selectField}>
                <select
                  id="report-period"
                  value={options.period}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    if (value === "all" || value === "custom") setOption("period", value);
                  }}
                >
                  <option value="all">{text.periodAll}</option>
                  <option value="custom">{text.periodCustom}</option>
                </select>
                <ChevronDownIcon />
              </div>
              {range && (
                <div className={s.dateFields}>
                  <label>
                    <span>{text.periodStart}</span>
                    <input type="date" value={range.start} required
                      aria-invalid={!startValid || reversed || undefined}
                      aria-describedby={rangeError ? "report-period-error" : undefined}
                      onChange={(event) => setOption("range", { ...range, start: event.currentTarget.value })} />
                  </label>
                  <label>
                    <span>{text.periodEnd}</span>
                    <input type="date" value={range.end} required
                      aria-invalid={!endValid || reversed || undefined}
                      aria-describedby={rangeError ? "report-period-error" : undefined}
                      onChange={(event) => setOption("range", { ...range, end: event.currentTarget.value })} />
                  </label>
                </div>
              )}
              {rangeError && <p className={s.periodError} id="report-period-error" role="status">{rangeError}</p>}
            </div>

            <fieldset className={s.optional}>
              <legend className={s.subheading}>{text.optional}</legend>
              {toggles.map(({ key, label }) => (
                <label key={key} className={s.check}>
                  <span className={s.toggleMark}>
                    <input type="checkbox" checked={options[key]} onChange={(event) => setOption(key, event.currentTarget.checked)} />
                    <CheckIcon />
                  </span>
                  {label}
                </label>
              ))}
            </fieldset>
          </div>

          {!rangeError && <div className={s.summary}>
            <h2 className={s.sectionTitle}>{text.summary}</h2>
            <dl>
              <div><dt>{text.records}</dt><dd className="numeric">{events.length}</dd></div>
              {options.costs ? (
                <div>
                  <dt>{text.costs}</dt>
                  <dd className="numeric">
                    {totals.length ? totals.map((total) => (
                      <span key={total.currency ?? ""}>{formatMoney(total.minorUnits, total.currency)}</span>
                    )) : text.costsNotSet}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>}

          <button type="button" className={s.previewLink} onClick={onPreview} data-press-feedback disabled={!!rangeError}>
            <NewsIcon />
            <span>
              <strong>{text.preview}</strong>
              {!rangeError && <span className={s.records}>{text.previewRecords(events.length)}</span>}
            </span>
            <ChevronDownIcon className={s.previewChevron} />
          </button>

          <p className={s.printHint}>{text.printHint}</p>
        </section>

        <section className={s.viewer} aria-label={text.preview}>
          <div className={s.viewerHead}>
            <h2 className={s.previewTitle}>{text.preview}</h2>
            {!rangeError && (
              <button type="button" className={s.zoom} onClick={() => setActualSize((value) => !value)}
                aria-label={text.actualSize} aria-pressed={actualSize}>100%</button>
            )}
          </div>
          <div className={s.paperViewport} ref={paperViewport} data-report-preview>
            {rangeError ? (
              previewOnly && <p className={s.periodError}>{rangeError}</p>
            ) : (
              <div className={s.paper} style={{ zoom: actualSize && previewOnly ? 1 : fitScale }}>
                <ReportSheet {...sheetProps} />
              </div>
            )}
          </div>
        </section>
      </div>

      <div className={s.mobileSave}>{saveButton}</div>
      {!rangeError && typeof document !== "undefined" ? createPortal(
        <div className={s.printRoot} data-report-print>
          <ReportSheet {...sheetProps} />
        </div>,
        document.body,
      ) : null}
    </main>
  );
}
