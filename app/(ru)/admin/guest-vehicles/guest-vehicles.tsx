"use client";

import { ScreenLink as Link } from "@/components/screen-navigation";
import { useEffect, useState } from "react";
import shell from "@/app/page.module.css";
import AccountControl from "@/components/account-control";
import SettingsMenu from "@/components/settings-menu";
import { api, ApiError, type GuestVehiclePage } from "@/lib/api";
import { commonAuthError, useAuth } from "@/lib/auth";
import { bodyTypeLabel, formatKm, fuelLabel } from "@/lib/compute";
import { formatDate } from "@/lib/i18n";
import { useLocale, useT } from "@/lib/i18n/react";
import styles from "./guest-vehicles.module.css";

const messages = {
  ru: {
    title: "Гостевые автомобили",
    received: "Получено",
    mileage: "Пробег",
    empty: "Гости пока не добавляли автомобили.",
    loading: "Загрузка…",
    unavailable: "Страница недоступна.",
    next: "Более ранние",
    latest: "К последним",
  },
  en: {
    title: "Guest vehicles",
    received: "Received",
    mileage: "Mileage",
    empty: "Guests haven't added any vehicles yet.",
    loading: "Loading…",
    unavailable: "Page unavailable.",
    next: "Older",
    latest: "Back to latest",
  },
};

export default function GuestVehicles() {
  const m = messages[useLocale()];
  const t = useT();
  const status = useAuth((s) => s.status);
  const userId = useAuth((s) => s.user?.id);

  return (
    <div className={shell.shell}>
      <main className={`${shell.main} ${styles.main}`}>
        <div className={styles.top}>
          <Link href="/">{t.garage.toGarage}</Link>
          <div className={styles.actions}>
            <AccountControl />
            <SettingsMenu />
          </div>
        </div>
        {status === "unknown" && <p role="status">{m.loading}</p>}
        {status === "guest" && <p>{m.unavailable}</p>}
        {status === "user" && userId && <GuestVehicleList key={userId} />}
      </main>
    </div>
  );
}

function GuestVehicleList() {
  const m = messages[useLocale()];
  const t = useT();
  const [before, setBefore] = useState<number>();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    before?: number;
    attempt: number;
    page?: GuestVehiclePage;
    error?: unknown;
  }>();

  useEffect(() => {
    let active = true;
    void api.guestVehicles(before).then(
      (page) => { if (active) setResult({ before, attempt, page }); },
      (error: unknown) => { if (active) setResult({ before, attempt, error }); },
    );
    return () => { active = false; };
  }, [before, attempt]);

  if (!result || result.before !== before || result.attempt !== attempt) {
    return <p role="status">{m.loading}</p>;
  }
  if (!result.page) {
    const err = result.error;
    if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
      return <p>{m.unavailable}</p>;
    }
    return (
      <div className={styles.actions}>
        <p role="alert">{commonAuthError(err)}</p>
        <button type="button" className={shell.primaryBtn} onClick={() => setAttempt(attempt + 1)}>{t.car.retry}</button>
      </div>
    );
  }

  const { vehicles, nextBefore } = result.page;
  const headings = [t.car.make, t.car.model, t.car.year, t.car.bodyType, t.car.fuel, t.car.engine, m.mileage, t.car.vin, m.received];
  return (
    <>
      <h1 className={shell.h1}>{m.title}</h1>
      {vehicles.length === 0 ? <p>{m.empty}</p> : (
        <div className={styles.tableScroll} role="region" aria-label={m.title} tabIndex={0}>
          <table className={styles.table}>
            <thead><tr>{headings.map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>
              {vehicles.map((v) => (
                <tr key={v.id}>
                  <td>{v.make}</td>
                  <td>
                    <Link
                      className={styles.vehicleLink}
                      href={v.vehicleId ? `/car/?id=${encodeURIComponent(v.vehicleId)}` : `/car/?guest=${v.id}`}
                      loadingIndicator="page"
                    >
                      {v.model}
                    </Link>
                  </td>
                  <td>{v.year ?? "—"}</td>
                  <td>{bodyTypeLabel(v.bodyType) ?? "—"}</td>
                  <td>{fuelLabel(v.fuelType) ?? "—"}</td>
                  <td>{v.engine ?? "—"}</td>
                  <td className="numeric">{v.currentMileageKm === undefined ? "—" : formatKm(v.currentMileageKm)}</td>
                  <td className="mono">{v.vin ?? "—"}</td>
                  <td><time dateTime={v.receivedAt}>{formatDate(v.receivedAt, {
                    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
                  })}</time></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(before !== undefined || nextBefore !== undefined) && (
        <div className={styles.actions}>
          {before !== undefined && <button type="button" className={shell.primaryBtn} onClick={() => setBefore(undefined)}>{m.latest}</button>}
          {nextBefore !== undefined && <button type="button" className={shell.primaryBtn} onClick={() => setBefore(nextBefore)}>{m.next}</button>}
        </div>
      )}
    </>
  );
}
