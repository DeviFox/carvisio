"use client";

import BrandMark from "@/components/brand-mark";
import { FamilySection } from "@/components/family-controls";
import VehicleCardHealth from "@/components/vehicle-card-health";
import VehicleCardOverview from "@/components/vehicle-card-overview";
import { useEffect, useId, useMemo, useState } from "react";
import { ScreenLink, useScreenRouter } from "@/components/screen-navigation";
import styles from "@/app/page.module.css";
import AddCarDialog from "@/components/add-car-dialog";
import AppBar, { VersionTag } from "@/components/app-bar";
import AccountControl from "@/components/account-control";
import SettingsMenu from "@/components/settings-menu";
import WhatsNew from "@/components/whats-new";
import AuthNotice from "@/components/auth-notice";
import OfflineBanner from "@/components/offline-banner";
import HelpReference from "@/components/intro-card";
import GarageWelcome, { hasSeenGarageWelcome, rememberGarageWelcome } from "@/components/garage-welcome";
import { createDemoGarage, DEMO_PATH } from "@/lib/demo-garage";
import { DELOREAN_IMAGE } from "@/lib/iso/vehicle-images";
import { HelpIcon, PlusIcon } from "@/components/icons";
import { useGarage } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { useSync } from "@/lib/sync";
import { useHydrated } from "@/lib/use-hydrated";
import { formatKm, fuelLabel, vehicleHealth, type VehicleHealth } from "@/lib/compute";
import { useT } from "@/lib/i18n/react";
import { tr } from "@/lib/i18n";
import { SEED_SYSTEMS, type Vehicle } from "@/lib/types";

function VehicleCardContents({ vehicle, health, demoBadge, imageSrc, descriptionId }: {
  vehicle: Vehicle;
  health: VehicleHealth;
  demoBadge?: string;
  imageSrc?: string;
  descriptionId?: string;
}) {
  const t = useT();
  return (
    <>
      <VehicleCardOverview bodyType={vehicle.bodyType} imageSrc={imageSrc}>
        {demoBadge && <span className={styles.demoBadge}>{demoBadge}</span>}
        <div className={styles.carName}>{vehicle.name}</div>
        <div id={descriptionId && `${descriptionId}-meta`} className={styles.carMeta}>
          {[vehicle.year, vehicle.fuelType && fuelLabel(vehicle.fuelType), vehicle.engine].filter(Boolean).join(" · ") || "—"}
        </div>
        {vehicle.currentMileageKm !== undefined ? (
          <div id={descriptionId && `${descriptionId}-mileage`} className={`${styles.carMileage} numeric mono`}>{formatKm(vehicle.currentMileageKm)}</div>
        ) : (
          <div id={descriptionId && `${descriptionId}-mileage`} className={styles.carMileageMissing}>{t.garage.mileageMissing}</div>
        )}
      </VehicleCardOverview>
      <VehicleCardHealth health={health} />
    </>
  );
}

function DemoVehicleCard() {
  const t = useT();
  const descriptionId = useId();
  const { store, vehicle } = useMemo(() => createDemoGarage(t), [t]);
  const { components, installedParts, inspections } = store.getState();
  const health = vehicleHealth(vehicle, components, installedParts, inspections);

  return (
    <ScreenLink href={DEMO_PATH} className={styles.carCard} data-press-feedback aria-label={t.garage.demo.open} aria-describedby={`${descriptionId}-meta ${descriptionId}-mileage`}>
      <VehicleCardContents vehicle={vehicle} health={health} demoBadge={t.garage.demo.badge} imageSrc={DELOREAN_IMAGE} descriptionId={descriptionId} />
    </ScreenLink>
  );
}

export default function HomeClient() {
  const router = useScreenRouter();
  const t = useT();
  const [open, setOpen] = useState(false);
  const hydrated = useHydrated();
  const [showIntro, setShowIntro] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);

  const vehicles = useGarage((s) => s.vehicles);
  const components = useGarage((s) => s.components);
  const installedParts = useGarage((s) => s.installedParts);
  const inspections = useGarage((s) => s.inspections);
  const ownerId = useGarage((s) => s.ownerId);
  const authStatus = useAuth((s) => s.status);
  const userId = useAuth((s) => s.user?.id);
  const inAccount = ownerId !== null;
  const garageReady = authStatus === "guest" ? !inAccount : authStatus === "user" && ownerId === userId;
  const offline = useSync((s) => s.offline);
  const refused = useSync((s) => s.refused);
  const waitingForGarage = !hydrated || (vehicles.length === 0 && !garageReady);
  const emptyGarage = !waitingForGarage && vehicles.length === 0;
  const showStatus = !waitingForGarage && (!emptyGarage || (inAccount && (offline || refused > 0)));

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("seed") === "demo") {
      router.replace(DEMO_PATH);
      return;
    }
    // This user-requested dialog comes from the URL on the client.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (params.get("dialog") === "add") setOpen(true);
    const seedBody = params.get("seed-body");
    if (seedBody) {
      const g = useGarage.getState();
      g.reset();
      const v = g.addVehicle({
        name: `Demo ${seedBody}`,
        make: "Demo",
        model: seedBody,
        year: 2020,
        bodyType: seedBody as never,
        currentMileageKm: 50000,
        units: "km",
        isDemo: true,
      });
      const names = tr().common.systemName;
      for (const category of SEED_SYSTEMS) g.addSystem({ vehicleId: v.id, name: names[category], category });
      router.replace(`/car?id=${encodeURIComponent(v.id)}`);
      return;
    }
  }, [router]);

  useEffect(() => {
    if (!hydrated || !garageReady) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("seed") === "demo" || params.has("seed-body")) return;
    if (vehicles.length > 0) {
      rememberGarageWelcome();
      return;
    }
    if (open || showIntro || params.get("dialog") === "add" || hasSeenGarageWelcome()) return;

    const frame = requestAnimationFrame(() => {
      if (hasSeenGarageWelcome() || useGarage.getState().vehicles.length > 0) return;
      rememberGarageWelcome();
      setWelcomeOpen(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [garageReady, hydrated, open, showIntro, vehicles.length]);

  function openHelp() {
    setShowIntro(true);
  }

  return (
    <>
      <div className={styles.shell}>
        <header className={styles.topBar}>
          <div className={styles.topBrand}>
            <div className={styles.brandMark} aria-hidden="true"><BrandMark /></div>
            <div className={styles.brandName}>carvisio</div>
          </div>
          <div className={styles.topActions}>
            <WhatsNew />
            <button type="button" className={styles.toolBtn} onClick={openHelp} aria-label={t.garage.howItWorks}>
              <HelpIcon />
            </button>
            <AccountControl compact />
            <SettingsMenu />
          </div>
        </header>
        <AppBar onHelp={openHelp} />

        <main className={styles.main}>
          <OfflineBanner hasSavedData={vehicles.length > 0} />
          <header className={styles.header}>
            <div>
              <h1 className={styles.h1}>{t.garage.title}</h1>
              <AuthNotice />
            </div>
          </header>

          {emptyGarage ? (
            <section className={styles.grid} aria-label={t.garage.carsInGarage}>
              <button type="button" className={styles.emptySlot} onClick={() => setOpen(true)}>
                <div className={styles.emptyIcon} aria-hidden="true"><PlusIcon /></div>
                <div className={styles.emptyTitle}>{t.garage.addCar}</div>
                <div className={styles.emptyDesc}>{t.garage.emptyDesc}</div>
              </button>
              <DemoVehicleCard />
            </section>
          ) : (
            <section aria-labelledby="garage-grid-label" aria-busy={waitingForGarage || undefined}>
              <h2 id="garage-grid-label" className="sr-only">
                {t.garage.carsInGarage}
              </h2>
              <div className={styles.grid}>
                {!waitingForGarage ? (
                  <>
                    {vehicles.map((v) => {
                      const health = vehicleHealth(v, components, installedParts, inspections);
                      return (
                        <button
                          key={v.id}
                          type="button"
                          className={styles.carCard}
                          data-press-feedback
                          onClick={() => router.push(`/car?id=${encodeURIComponent(v.id)}`)}
                        >
                          <VehicleCardContents vehicle={v} health={health} />
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className={`${styles.emptySlot} ${styles.emptySlotMore}`}
                      onClick={() => setOpen(true)}
                      aria-label={t.garage.addAnotherCar}
                    >
                      <div className={styles.emptyIcon} aria-hidden="true">
                        <PlusIcon />
                      </div>
                      <div className={styles.emptyTitle}>{t.garage.addCar}</div>
                    </button>
                  </>
                ) : (
                  <div className={styles.ghostLoad} aria-hidden="true" />
                )}
              </div>
            </section>
          )}

          {hydrated && <FamilySection />}

          {showStatus && (
            <div className={styles.statusLine}>
              <span className={styles.statusDot} aria-hidden="true" />
              <strong>{vehicles.length}</strong>
              {t.garage.cars(vehicles.length)}
              <span className={styles.sep}>·</span>
              <span className={styles.statusNote}>
                {!inAccount
                  ? t.garage.storedLocally
                  : refused > 0
                    ? t.garage.refused
                    : offline
                    ? t.garage.offline
                    : t.garage.synced}
              </span>
            </div>
          )}
        </main>
        <VersionTag />
      </div>

      {showIntro ? <HelpReference onClose={() => setShowIntro(false)} /> : null}
      {welcomeOpen && emptyGarage && !open && !showIntro && (
        <GarageWelcome
          signedIn={inAccount}
          onClose={() => setWelcomeOpen(false)}
          onAddCar={() => {
            setWelcomeOpen(false);
            setOpen(true);
          }}
        />
      )}

      <AddCarDialog
        open={open}
        onClose={() => setOpen(false)}
        onSaved={(id) => {
          rememberGarageWelcome();
          router.push(`/car?id=${encodeURIComponent(id)}`);
        }}
      />
    </>
  );
}
