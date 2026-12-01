"use client";

import { BrandOutline } from "./brand-mark";
import { useLocale } from "@/lib/i18n/react";
import styles from "./garage-loader.module.css";

export default function GarageLoader({ variant = "screen" }: { variant?: "screen" | "navigation" }) {
  const locale = useLocale();
  return (
    <div className={styles[variant]} role="status" aria-label={locale === "en" ? "Loading" : "Загрузка"}>
      <svg className={styles.dial} viewBox="-1 -1 34 34" fill="none" aria-hidden="true">
        <rect className={styles.tile} width="32" height="32" rx="9" />
        <BrandOutline className={styles.rim} />
        <g className={styles.details} transform="translate(16 17) scale(.8) translate(-16 -16)">
          {[-120, -90, -60, -30, 0, 30, 60, 90, 120].map(angle => (
            <path key={angle} d="M16 5v1.5" transform={`rotate(${angle} 16 16)`} stroke="currentColor" strokeOpacity=".65" strokeWidth=".75" />
          ))}
          <g className={styles.needle}>
            <path d="M15.3 16.5 16 7.4l.7 9.1z" fill="currentColor" />
            <circle cx="16" cy="16" r="1.35" fill="currentColor" />
          </g>
        </g>
      </svg>
      {variant === "screen" && <span className={styles.name} aria-hidden="true">carvisio</span>}
    </div>
  );
}
