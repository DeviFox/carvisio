"use client";

import { useScreenRouter } from "./screen-navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import shell from "@/app/page.module.css";
import { canUseMaintenancePreview, useAuth } from "@/lib/auth";
import { setLocale, storeLocale, type Locale } from "@/lib/i18n";
import { useLocale, usePageLocale, useT } from "@/lib/i18n/react";
import { getPref, setPref, subscribe, type ThemePref } from "@/lib/theme";
import { BellIcon, SettingsIcon } from "./icons";
import PushSettings from "./push-settings";
import { push } from "@/lib/i18n/messages/push";
import { useInstallPrompt } from "./pwa-provider";
import styles from "./settings-menu.module.css";

const languages = [
  { locale: "ru", name: "Русский" },
  { locale: "en", name: "English" },
] as const satisfies readonly { locale: Locale; name: string }[];
const themes: readonly ThemePref[] = ["system", "light", "dark"];
const defaultTheme = () => "system" as const;

function showIosInstallHelp() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios && !("standalone" in navigator && navigator.standalone)
    && !window.matchMedia("(display-mode: standalone)").matches;
}

export default function SettingsMenu() {
  const t = useT().garage.settings;
  const locale = useLocale();
  const { alternates } = usePageLocale();
  const router = useScreenRouter();
  const install = useInstallPrompt();
  const theme = useSyncExternalStore(subscribe, getPref, defaultTheme);
  const showNotifications = useAuth(canUseMaintenancePreview);
  const [open, setOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;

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
  }, [open]);

  function chooseLanguage(next: Locale) {
    const target = alternates?.[next];
    if (target) {
      storeLocale(next);
      setOpen(false);
      buttonRef.current?.focus();
      router.push(target);
    } else {
      setLocale(next);
    }
  }

  return (
    <div
      className={styles.root}
      ref={rootRef}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={`${shell.toolBtn} ${styles.trigger}`}
        aria-label={t.title}
        title={t.title}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
      >
        <SettingsIcon />
      </button>
      {open && (
        <div className={styles.panel} id={panelId}>
          <fieldset className={styles.group}>
            <legend>{t.language}</legend>
            {languages.map(({ locale: option, name }) => (
              <label key={option} lang={option} className={styles.option}>
                <input
                  type="radio"
                  name={`${panelId}-language`}
                  value={option}
                  checked={locale === option}
                  onChange={() => chooseLanguage(option)}
                />
                {name}
              </label>
            ))}
          </fieldset>
          <fieldset className={styles.group}>
            <legend>{t.theme}</legend>
            {themes.map((option) => (
              <label key={option} className={styles.option}>
                <input
                  type="radio"
                  name={`${panelId}-theme`}
                  value={option}
                  checked={theme === option}
                  onChange={() => setPref(option)}
                />
                {t.themes[option]}
              </label>
            ))}
          </fieldset>
          {showNotifications && (
            <button type="button" className={`${styles.option} ${styles.notifications}`} onClick={() => {
              setOpen(false);
              buttonRef.current?.focus();
              setNotificationsOpen(true);
            }}>
              <BellIcon width={16} height={16} />
              {push[locale].settings}
            </button>
          )}
          {install ? (
            <button
              type="button"
              className={`${styles.option} ${styles.installButton}`}
              onClick={() => {
                install();
                setOpen(false);
                buttonRef.current?.focus();
              }}
            >
              {t.install}
            </button>
          ) : showIosInstallHelp() && (
            <details>
              <summary className={`${styles.option} ${styles.installSummary}`}>{t.install}</summary>
              <p className={styles.installHelp}>{t.installIos}</p>
            </details>
          )}
        </div>
      )}
      {showNotifications && notificationsOpen && <PushSettings onClose={() => setNotificationsOpen(false)} />}
    </div>
  );
}
