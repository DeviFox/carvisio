"use client";

import BrandMark from "@/components/brand-mark";
import { ScreenLink as Link } from "./screen-navigation";
import styles from "@/app/page.module.css";
import { GarageIcon, HelpIcon, MessageIcon } from "./icons";
import AccountControl from "./account-control";
import SettingsMenu from "./settings-menu";
import WhatsNew from "./whats-new";
import FeedbackHost from "./feedback-dialog";
import { APP_VERSION, useFeedback } from "@/lib/feedback";
import { useLocale, useT } from "@/lib/i18n/react";
import { LOCALIZED_PATHS } from "@/lib/i18n";

type Props = {
  // Below the garage the garage icon is the way home; on the garage it marks where you are.
  home?: boolean;
  // Opens help for the current page.
  onHelp?: () => void;
  // Auth pages keep just the way home and appearance settings.
  bare?: boolean;
};

// Desktop: a slim row in the page's top margin, not a separate header.
// Phones keep their own top bar with the page's primary action.
export default function AppBar({ home, onHelp, bare }: Props) {
  const t = useT();
  return (
    <div className={styles.appBar}>
      <nav className={styles.brand} aria-label={t.garage.sections}>
        <span className={styles.brandMark} aria-hidden="true"><BrandMark /></span>
        <span className={styles.brandName}>carvisio</span>
        {/* Next to the brand, where the eye starts: the way back to the garage. */}
        {home ? (
          <Link href="/" direction="back" className={styles.toolBtn} aria-label={t.garage.toGarage} title={t.garage.toGarage}>
            <GarageIcon />
          </Link>
        ) : (
          <span className={`${styles.toolBtn} ${styles.toolCurrent}`} aria-current="page" aria-label={t.garage.garage} title={t.garage.garage}>
            <GarageIcon />
          </span>
        )}
      </nav>
      <div className={styles.appTools}>
        {bare ? null : <WhatsNew />}
        {onHelp ? (
          <button type="button" className={styles.toolBtn} onClick={onHelp} aria-label={t.garage.howItWorks} title={t.garage.howItWorks}>
            <HelpIcon />
          </button>
        ) : null}
        {bare ? null : <AccountControl />}
        <SettingsMenu />
      </div>
    </div>
  );
}

// The footer also hosts the feedback dialog.
export function VersionTag() {
  const t = useT();
  const locale = useLocale();
  const showFeedback = useFeedback((st) => st.show);
  return (
    <footer className={styles.version}>
      <nav className={styles.footerLinks} aria-label={t.garage.aboutNav}>
        <Link href={LOCALIZED_PATHS.journal[locale]}>{t.garage.journalLink}</Link>
        <Link href={LOCALIZED_PATHS.costs[locale]}>{t.garage.costsLink}</Link>
        <Link href={LOCALIZED_PATHS.parts[locale]}>{t.garage.partsLink}</Link>
      </nav>
      {/* Not one of the reading links: an action, set apart and drawn as a control. */}
      <button type="button" className={styles.feedbackBtn} onClick={showFeedback}>
        <MessageIcon width={16} height={16} />
        {t.feedback.link}
      </button>
      <span className={styles.versionNumber}>v{APP_VERSION}</span>
      <FeedbackHost />
    </footer>
  );
}
