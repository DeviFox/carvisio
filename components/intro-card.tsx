"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import s from "./intro-card.module.css";
import d from "./dialog.module.css";
import { ArrowLeftIcon, ArrowRightIcon, CarIcon, CheckIcon, ChevronDownIcon, CloseIcon, ExportIcon, EyeIcon, HistoryIcon, LayersIcon, NewsIcon, PhoneIcon, RepeatIcon } from "./icons";
import { ScreenLink, useScreenRouter } from "./screen-navigation";
import StatusPill from "./status-pill";
import { systemIcon } from "./system-list";
import { DEMO_HELP_TOPICS, DEMO_MILEAGE_KM, DEMO_OIL, DEMO_PATH, DEMO_TYRES, type DemoHelpTopic } from "@/lib/demo-garage";
import { componentStatus, computeResource, formatKm, formatMoney, resourceSummary } from "@/lib/compute";
import { useModal } from "@/lib/use-modal";
import { useT } from "@/lib/i18n/react";
import { useFeedback } from "@/lib/feedback";

const HELP_TOPICS = ["install", ...DEMO_HELP_TOPICS] as const;
type HelpTopic = (typeof HELP_TOPICS)[number];

const TOPIC_ICONS = { install: PhoneIcon, systems: LayersIcon, replacement: HistoryIcon, mileage: NewsIcon, repeat: RepeatIcon, report: ExportIcon, inspection: EyeIcon };

function HelpPreview({ topic }: { topic: DemoHelpTopic }) {
  const t = useT();
  const oil = t.common.fluidName.engine_oil;
  const interval = formatKm(DEMO_OIL.intervalKm);
  const oilResource = computeResource(
    { installedAtMileageKm: DEMO_OIL.changedAtKm, expectedLifeKm: DEMO_OIL.intervalKm },
    { currentMileageKm: DEMO_MILEAGE_KM },
  );

  switch (topic) {
    case "systems": {
      const { label, text } = componentStatus(oilResource);
      return (
        <div className={s.systemPreview}>
          <div className={s.previewRow}>
            <span className={s.previewIcon} aria-hidden="true">{systemIcon("engine")}</span>
            <strong>{t.common.systemName.engine}</strong>
            <ChevronDownIcon className={s.previewChevron} aria-hidden="true" />
          </div>
          <div className={s.previewRow}>
            <span>{oil}</span>
            <StatusPill label={label} text={text} size="sm" />
          </div>
        </div>
      );
    }
    case "replacement":
    case "repeat":
      return (
        <div className={s.formPreview}>
          <strong>{topic === "repeat" ? t.records.repeatTitle(oil) : oil}</strong>
          <dl className={s.previewFields}>
            <div>
              <dt>{topic === "repeat" ? t.records.cost : t.records.mileage}</dt>
              <dd className={`${d.input} numeric`}>{topic === "repeat" ? formatMoney(DEMO_OIL.costMinorUnits, DEMO_OIL.currency) : formatKm(DEMO_OIL.changedAtKm)}</dd>
            </div>
            <div>
              <dt>{t.records.lifeByMileage}</dt>
              <dd className={`${d.input} numeric`}>{interval}</dd>
            </div>
          </dl>
        </div>
      );
    case "mileage":
      return (
        <div className={s.mileagePreview}>
          <div className={s.previewRow}>
            <div className={s.previewOdo}>
              <span>{t.car.currentMileage}</span>
              <strong className="mono numeric">{formatKm(DEMO_MILEAGE_KM)}</strong>
            </div>
            <span className={s.previewButton}>{t.car.updateMileage}</span>
          </div>
          <div className={s.previewRow}>
            <span>{oil}</span>
            <span className="numeric">{resourceSummary(oilResource)}</span>
          </div>
        </div>
      );
    case "report":
      return (
        <div className={s.reportPreview}>
          <div className={s.previewRow}>
            <strong>{t.report.title}</strong>
            <span className={s.previewButton}><ExportIcon aria-hidden="true" /> {t.report.savePdf}</span>
          </div>
          <div className={s.previewOptions}>
            <span><i className={s.previewCheck} />{t.report.optCosts}</span>
            <span><i className={`${s.previewCheck} ${s.checked}`}><CheckIcon aria-hidden="true" /></i>{t.report.optStatus}</span>
          </div>
        </div>
      );
    case "inspection":
      return (
        <>
          <div className={s.previewRow}><strong>{t.garage.demo.tires}</strong></div>
          <div className={s.previewRow}>
            <span>{t.garage.intro.details.inspection.estimate}</span>
            <strong className="numeric">{t.common.left(formatKm(DEMO_TYRES.installedAtKm + DEMO_TYRES.intervalKm - DEMO_MILEAGE_KM))}</strong>
          </div>
          <div className={s.previewRow}>
            <span>{t.records.result}</span>
            <StatusPill label="attention" text={t.common.status.attention} size="sm" />
          </div>
        </>
      );
  }
}

export default function HelpReference({ onClose, onTry }: { onClose: () => void; onTry?: (topic: DemoHelpTopic) => void }) {
  const titleId = useId();
  const practiceId = useId();
  const t = useT();
  const i = t.garage.intro;
  const [topic, setTopic] = useState<HelpTopic | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lastTopic = useRef<HelpTopic | null>(null);
  const listScroll = useRef(0);
  const closeRef = useRef<HTMLButtonElement>(null);
  const showFeedback = useFeedback((st) => st.show);
  const router = useScreenRouter();
  const { overlayClick, trapTab, close, animateClose } = useModal(true, onClose, dialogRef, { initialFocus: closeRef });
  const practiceTopic = topic === "install" ? null : topic;
  const current = practiceTopic ? i.details[practiceTopic] : null;

  function navigateToDemo(event: { preventDefault: () => void }, href: string) {
    event.preventDefault();
    animateClose(() => {
      onClose();
      router.push(href);
    });
  }

  function select(next: HelpTopic) {
    listScroll.current = contentRef.current?.scrollTop ?? 0;
    setTopic(next);
  }

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    if (topic) {
      lastTopic.current = topic;
      content.scrollTop = 0;
      headingRef.current?.focus({ preventScroll: true });
    } else if (lastTopic.current) {
      content.scrollTop = listScroll.current;
      content.querySelector<HTMLButtonElement>(`[data-help-topic="${lastTopic.current}"]`)?.focus({ preventScroll: true });
      lastTopic.current = null;
    }
  }, [topic]);

  return (
    <div className={d.overlay} onClick={overlayClick} role="presentation">
      <div
        ref={dialogRef}
        className={s.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => trapTab(e, dialogRef.current)}
      >
        <header className={s.header}>
          <div className={s.headerTitle}>
            {topic && (
              <button type="button" className={d.close} onClick={() => setTopic(null)} aria-label={i.back} title={i.back}>
                <ArrowLeftIcon aria-hidden="true" />
              </button>
            )}
            <h2 ref={headingRef} id={titleId} className={s.title} tabIndex={-1}>{topic ? i.topics[topic].label : i.heading}</h2>
          </div>
          <button ref={closeRef} type="button" className={d.close} onClick={close} aria-label={t.common.close}>
            <CloseIcon aria-hidden="true" />
          </button>
        </header>

        <div className={s.content} ref={contentRef}>
          {topic === "install" ? (
            <div className={`${s.topicDetail} ${s.installDetail}`}>
              <p>{i.install.intro}</p>
              <ul className={s.platforms} role="list">
                {i.install.platforms.map(({ label, description }) => (
                  <li key={label}>
                    <h3>{label}</h3>
                    <p>{description}</p>
                  </li>
                ))}
              </ul>
              <p className={s.offlineNote}>{i.install.offline}</p>
            </div>
          ) : practiceTopic && current ? (
            <div className={s.topicDetail}>
              <ol className={s.steps} role="list">
                {current.steps.map(({ label, description }) => (
                  <li key={label}>
                    <h3>{label}</h3>
                    <p>{description}</p>
                  </li>
                ))}
              </ol>
              <figure className={s.example}>
                <figcaption className={s.exampleCaption}>{i.example}</figcaption>
                <div className={s.preview}><HelpPreview topic={practiceTopic} /></div>
              </figure>
            </div>
          ) : (
            <ul className={s.topicList}>
              {!onTry && (
                <li className={s.demoTopic}>
                  <ScreenLink href={DEMO_PATH} className={s.topic} onNavigate={(event) => navigateToDemo(event, DEMO_PATH)}>
                    <span className={s.topicIcon}><CarIcon aria-hidden="true" /></span>
                    <span className={s.topicText}><strong>{i.topics.demo.label}</strong><span>{i.topics.demo.description}</span></span>
                    <ArrowRightIcon className={s.topicArrow} aria-hidden="true" />
                  </ScreenLink>
                </li>
              )}
              {HELP_TOPICS.map((key) => {
                const Icon = TOPIC_ICONS[key];
                return (
                  <li key={key}>
                    <button type="button" className={s.topic} data-help-topic={key} onClick={() => select(key)}>
                      <span className={s.topicIcon}><Icon aria-hidden="true" /></span>
                      <span className={s.topicText}><strong>{i.topics[key].label}</strong><span>{i.topics[key].description}</span></span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {practiceTopic ? (
          <div className={`${s.footer} ${s.practiceFooter}`}>
            <span id={practiceId}>{i.practice}</span>
            {onTry ? (
              <button type="button" className={`${d.primary} ${s.tryButton}`} aria-describedby={practiceId} onClick={() => animateClose(() => {
                onClose();
                requestAnimationFrame(() => onTry(practiceTopic));
              })}>{i.actions[practiceTopic]} <ArrowRightIcon aria-hidden="true" /></button>
            ) : (
              <ScreenLink
                href={`${DEMO_PATH}?try=${practiceTopic}`}
                className={`${d.primary} ${s.tryButton}`}
                aria-describedby={practiceId}
                onNavigate={(event) => navigateToDemo(event, `${DEMO_PATH}?try=${practiceTopic}`)}
              >
                {i.actions[practiceTopic]} <ArrowRightIcon aria-hidden="true" />
              </ScreenLink>
            )}
          </div>
        ) : !topic && (
          <div className={s.footer}>
            <span>{t.feedback.introPrompt}</span>
            <button type="button" className={s.writeLink} onClick={() => animateClose(() => {
              onClose();
              showFeedback();
            })}>{t.feedback.introLink}</button>
          </div>
        )}
      </div>
    </div>
  );
}
