"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal, flushSync } from "react-dom";
import { useScreenRouter } from "./screen-navigation";
import shell from "@/app/page.module.css";
import { setLocale, storeLocale, type Locale } from "@/lib/i18n";
import { useLocale, usePageLocale, useT } from "@/lib/i18n/react";
import { getPref, setPref, subscribe, type ThemePref } from "@/lib/theme";
import { useModal } from "@/lib/use-modal";
import { useFeedback } from "@/lib/feedback";
import { push } from "@/lib/i18n/messages/push";
import { ArrowLeftIcon, BellIcon, CheckIcon, ChevronDownIcon, CloseIcon, GlobeIcon, HelpIcon, MessageIcon, MoonIcon, NewsIcon, SettingsIcon, SunIcon, ThemeAutoIcon } from "./icons";
import PushSettings from "./push-settings";
import HelpReference from "./intro-card";
import { useReleaseUpdates, WhatsNewDialog } from "./whats-new";
import styles from "./settings-menu.module.css";

const languages = [
  { locale: "ru", name: "Русский", translation: "Russian" },
  { locale: "en", name: "English", translation: "Английский" },
] as const satisfies readonly { locale: Locale; name: string; translation: string }[];
const themes: readonly ThemePref[] = ["system", "light", "dark"];
const themeIcons = { system: ThemeAutoIcon, light: SunIcon, dark: MoonIcon };
const defaultTheme = () => "system" as const;
const mobileQuery = "(max-width: 820px)";
const isMobile = () => window.matchMedia(mobileQuery).matches;
const notMobile = () => false;
function subscribeMobile(listener: () => void) {
  const query = window.matchMedia(mobileQuery);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

type Section = "main" | "language" | "theme";

const ease = "cubic-bezier(0.2, 0.9, 0.2, 1)";
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// The whole page recolours at once; a short crossfade makes the switch read as one change.
function switchTheme(next: ThemePref) {
  if (next === getPref()) return;
  if (!document.startViewTransition || reducedMotion()) return setPref(next);
  document.documentElement.dataset.themeSwitch = "";
  const transition = document.startViewTransition(() => flushSync(() => setPref(next)));
  void transition.finished.finally(() => delete document.documentElement.dataset.themeSwitch);
}

export default function SettingsMenu({ onHelp }: { onHelp?: () => void }) {
  const text = useT();
  const t = text.garage.settings;
  const locale = useLocale();
  const { alternates } = usePageLocale();
  const router = useScreenRouter();
  const showFeedback = useFeedback((state) => state.show);
  const theme = useSyncExternalStore(subscribe, getPref, defaultTheme);
  const mobile = useSyncExternalStore(subscribeMobile, isMobile, notMobile);
  const { unread, ...releases } = useReleaseUpdates();
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<Section>("main");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [newsOpen, setNewsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  // Drilling into a section slides forward; going back slides the other way, and the panel eases to its new height.
  const [direction, setDirection] = useState<"forward" | "back" | null>(null);
  const fromHeight = useRef<number | null>(null);
  const { dismiss, overlayClick, trapTab, animateClose } = useModal(open && mobile, () => setOpen(false), panelRef);

  useEffect(() => {
    if (!open || mobile) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [open, mobile]);

  useEffect(() => {
    if (open && !mobile) panelRef.current?.focus({ preventScroll: true });
  }, [open, mobile, section]);

  function go(next: Section) {
    fromHeight.current = panelRef.current?.offsetHeight ?? null;
    setDirection(next === "main" ? "back" : "forward");
    setSection(next);
  }

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const from = fromHeight.current;
    fromHeight.current = null;
    if (!panel || from === null || reducedMotion()) return;
    const to = panel.offsetHeight;
    if (Math.abs(to - from) < 2) return;
    panel.style.overflow = "hidden";
    const animation = panel.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 220, easing: ease });
    const restore = () => { panel.style.overflow = ""; };
    animation.onfinish = restore;
    animation.oncancel = restore;
    return () => animation.cancel();
  }, [section]);

  function leave(action: () => void) {
    const finish = () => {
      setOpen(false);
      buttonRef.current?.focus({ preventScroll: true });
      action();
    };
    if (mobile) animateClose(finish);
    else finish();
  }

  function chooseLanguage(next: Locale) {
    const target = alternates?.[next];
    if (target && next !== locale) {
      leave(() => {
        storeLocale(next);
        router.push(target);
      });
    } else {
      setLocale(next);
    }
  }

  const ThemeIcon = themeIcons[theme];
  const panel = (
    <div
      className={styles.panel}
      id={panelId}
      ref={panelRef}
      role="dialog"
      aria-modal={mobile || undefined}
      aria-labelledby={`${panelId}-title`}
      tabIndex={-1}
      onKeyDown={mobile ? (event) => trapTab(event, panelRef.current) : undefined}
    >
      <span className={styles.handle} aria-hidden="true" />
      <header className={styles.header}>
        {!mobile && section !== "main" && (
          <button type="button" className={styles.back} onClick={() => go("main")} aria-label={t.title}>
            <ArrowLeftIcon />
          </button>
        )}
        <h2 key={mobile ? undefined : section} id={`${panelId}-title`} className={styles.title} data-direction={mobile ? undefined : direction ?? undefined}>
          {mobile || section === "main" ? t.title : section === "language" ? t.language : t.theme}
        </h2>
        <button type="button" className={styles.close} onClick={() => { if (mobile) void dismiss(); else leave(() => {}); }} aria-label={text.common.close}>
          <CloseIcon />
        </button>
      </header>

      <div key={mobile ? undefined : section} className={styles.body} data-direction={mobile ? undefined : direction ?? undefined}>
      {mobile || section === "language" ? (
        <fieldset className={styles.group}>
          <legend className={styles.groupTitle}>{t.appLanguage}</legend>
          <div className={styles.languages}>
            {languages.map(({ locale: option, name, translation }) => (
              <label key={option} lang={option} className={styles.languageOption}>
                <input type="radio" name={`${panelId}-language`} value={option} checked={locale === option} onChange={() => chooseLanguage(option)} />
                <span className={styles.languageText}><span>{name}</span><small>{translation}</small></span>
                <CheckIcon className={styles.optionCheck} />
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {mobile || section === "theme" ? (
        <fieldset className={`${styles.group} ${styles.themeGroup}`}>
          <legend className={styles.groupTitle}>{t.appearance}</legend>
          <div className={styles.themes}>
            {themes.map((option) => (
              <label key={option} className={styles.themeOption}>
                <input type="radio" name={`${panelId}-theme`} value={option} checked={theme === option} onChange={() => switchTheme(option)} />
                <ThemePreview theme={option} />
                <span className={styles.themeName}>{t.themes[option]}</span>
                <span className={styles.themeRadio} aria-hidden="true"><CheckIcon /></span>
                <CheckIcon className={styles.optionCheck} />
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {(mobile || section === "main") && (
        <>
          <div className={styles.preferences}>
            {!mobile && <>
              <button type="button" className={styles.row} onClick={() => go("language")}>
                <GlobeIcon /><span>{t.language}</span><span className={styles.value}>{languages.find((item) => item.locale === locale)?.name}</span><Chevron />
              </button>
              <button type="button" className={styles.row} onClick={() => go("theme")}>
                <ThemeIcon /><span>{t.theme}</span><span className={styles.value}>{t.themes[theme]}</span><Chevron />
              </button>
            </>}
            <button type="button" className={`${styles.row} ${styles.notifications}`} onClick={() => leave(() => setNotificationsOpen(true))} aria-haspopup="dialog">
              <BellIcon /><span>{push[locale].settings}</span><Chevron />
            </button>
            <button type="button" className={styles.row} onClick={() => leave(onHelp ?? (() => setHelpOpen(true)))} aria-haspopup="dialog">
              <HelpIcon /><span>{t.reference}</span><Chevron />
            </button>
            <button type="button" className={styles.row} onClick={() => leave(() => setNewsOpen(true))} aria-haspopup="dialog" aria-label={unread ? text.whatsNew.unread : text.whatsNew.title}>
              <NewsIcon /><span>{text.whatsNew.title}</span>{unread && <span className={styles.unreadDot} aria-hidden="true" />}<Chevron />
            </button>
            <button type="button" className={styles.row} onClick={() => leave(showFeedback)} aria-haspopup="dialog">
              <MessageIcon /><span>{text.feedback.link}</span><Chevron />
            </button>
          </div>
        </>
      )}
      </div>
    </div>
  );

  return (
    <div className={styles.root} ref={rootRef} onBlur={(event) => {
      if (!mobile && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button ref={buttonRef} type="button" className={`${shell.toolBtn} ${styles.trigger}`} aria-label={t.title} title={t.title}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined} aria-describedby={unread ? `${panelId}-unread` : undefined}
        onClick={() => { setSection("main"); setDirection(null); setOpen(!open); }}>
        <SettingsIcon />
        {unread && <><span className={styles.triggerDot} aria-hidden="true" /><span id={`${panelId}-unread`} className="sr-only">{text.whatsNew.unread}</span></>}
      </button>
      {open && (mobile ? createPortal(<div className={styles.overlay} role="presentation" onClick={overlayClick}>{panel}</div>, document.body) : panel)}
      {notificationsOpen && <PushSettings onClose={() => setNotificationsOpen(false)} />}
      {newsOpen && createPortal(<WhatsNewDialog {...releases} onClose={() => setNewsOpen(false)} />, document.body)}
      {helpOpen && <HelpReference onClose={() => setHelpOpen(false)} />}
    </div>
  );
}

function Chevron() {
  return <ChevronDownIcon className={styles.chevron} />;
}

function ThemePreview({ theme }: { theme: ThemePref }) {
  return (
    <span className={`${styles.preview} ${styles[`preview_${theme}`]}`} aria-hidden="true">
      <span className={styles.previewBar}><i /><i /></span>
      <span className={styles.previewHeading} />
      <span className={styles.previewCards}><i /><i /></span>
      <span className={styles.previewFooter} />
    </span>
  );
}
