import { create } from "zustand";
import { canUseMaintenancePreview, useAuth } from "./auth";
import type { GarageData } from "./types";

const seenKey = "carvisio.push-offer-seen.v1";

export const usePushOffer = create<{ requested: boolean }>(() => ({ requested: false }));

export function hasReplacementIntervals(garage: Pick<GarageData, "components" | "installedParts" | "systems" | "vehicles">) {
  const vehicles = new Set(garage.vehicles.filter((car) => !car.isDemo).map((car) => car.id));
  const systems = new Set(garage.systems.filter((system) => !system.isArchived && vehicles.has(system.vehicleId)).map((system) => system.id));
  const components = new Set(garage.components.filter((component) => !component.isArchived && systems.has(component.systemId)).map((component) => component.id));
  return garage.installedParts.some((part) => components.has(part.componentId)
    && part.removedAtDate === undefined && part.removedAtMileageKm === undefined
    && ((part.expectedLifeKm ?? 0) > 0 || (part.expectedLifeDays ?? 0) > 0));
}

export function offerPushAfterFirstInterval() {
  if (!canUseMaintenancePreview(useAuth.getState())) return;
  try { if (localStorage.getItem(seenKey)) return; } catch {}
  usePushOffer.setState({ requested: true });
}

export function dismissPushOffer() {
  try { localStorage.setItem(seenKey, "1"); } catch {}
  usePushOffer.setState({ requested: false });
}
