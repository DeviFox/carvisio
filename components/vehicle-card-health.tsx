"use client";

import styles from "@/app/page.module.css";
import type { VehicleHealth } from "@/lib/compute";
import { useT } from "@/lib/i18n/react";
import StatusPill from "./status-pill";
import { systemStatusWord } from "./system-list";

export default function VehicleCardHealth({ health }: { health: VehicleHealth }) {
  const { tracking, noLifeSet, addFirstReplacement } = useT().garage;
  const detail = health.flagged.length > 0
    ? health.flagged.join(", ")
    : health.known > 0 ? tracking(health.known) : health.total > 0 ? noLifeSet : addFirstReplacement;

  return (
    <div className={styles.carCardFooter}>
      <StatusPill label={health.label} text={health.text ?? systemStatusWord(health.label)} size="sm" />
      <span className={styles.carHealth}>{detail}</span>
    </div>
  );
}
