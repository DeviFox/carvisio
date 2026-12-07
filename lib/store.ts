"use client";

import { create, createStore, useStore, type StateCreator } from "zustand";
import { createContext, useContext } from "react";
import type { GarageSnapshot } from "./api";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  Component,
  ComponentInspection,
  GarageData,
  ID,
  InstalledPart,
  MaintenanceEvent,
  MaintenanceReminder,
  MileageEntry,
  SCHEMA_VERSION,
  FLUIDS,
  POSITIONED_CATEGORIES,
  Vehicle,
  VehicleSystem,
  emptyGarage,
} from "./types";
import {
  type ComponentPosition,
  findActiveInstalledPart,
  findComponentByName,
  formatKm,
} from "./compute";
import {
  type AddRecordInput,
  type AddRecordResult,
  type EventPatch,
  installsPart,
  kindForNewComponent,
  retiredBy,
} from "./records";
import { moveLegacyStorage } from "./legacy-storage";
import { tr } from "./i18n";

export type { AddRecordInput, AddRecordResult, EventPatch };

// Record ids are UUIDs: the server keys every record by the id the browser
// gave it. Older browsers without randomUUID get a v4 UUID by hand.
export function newId(): ID {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const uid = newId;

const now = () => new Date().toISOString();

type AddVehicleInput = Omit<Vehicle, "id" | "createdAt" | "updatedAt">;

type AddComponentInput = Omit<Component, "id" | "isArchived">;

type AddInstalledPartInput = Omit<InstalledPart, "id">;

type AddEventInput = Omit<MaintenanceEvent, "id">;


interface GarageState extends GarageData {
  // The account this garage belongs to; null for a guest's garage.
  // Set by lib/sync.ts, never by the UI.
  ownerId: ID | null;

  addVehicle: (input: AddVehicleInput) => Vehicle;
  updateVehicle: (id: ID, patch: Partial<Vehicle>) => void;
  deleteVehicle: (id: ID) => void;
  setLastViewedVehicle: (id: ID | null) => void;

  addSystem: (
    input: Omit<VehicleSystem, "id" | "isArchived" | "sortOrder"> & {
      sortOrder?: number;
    },
  ) => VehicleSystem;
  archiveSystem: (id: ID) => void;

  addComponent: (input: AddComponentInput) => Component;
  updateComponent: (id: ID, patch: Partial<Component>) => void;
  archiveComponent: (id: ID) => void;
  // Returns an error message, or null when the name was saved.
  renameComponent: (id: ID, name: string) => string | null;
  // Returns an error message, or null when the position was saved.
  setComponentPosition: (id: ID, position: ComponentPosition) => string | null;
  // Removes a component and everything recorded only for it: its parts,
  // inspections, reminders and the records that touch no other component.
  deleteComponent: (id: ID) => void;

  addInstalledPart: (input: AddInstalledPartInput) => InstalledPart;

  updateInstalledPart: (
    id: ID,
    patch: Partial<Pick<InstalledPart, "expectedLifeKm" | "expectedLifeDays">>,
  ) => void;

  addEvent: (input: AddEventInput) => MaintenanceEvent;
  // Removes a record and undoes what it did: a replacement's part goes away and
  // the part it retired becomes active again; an inspection's result goes too.
  deleteEvent: (id: ID) => void;
  updateEvent: (id: ID, patch: EventPatch) => AddRecordResult;

  addRecord: (input: AddRecordInput) => AddRecordResult;

  addReminder: (input: Omit<MaintenanceReminder, "id" | "status" | "priority">) => MaintenanceReminder;
  updateReminder: (id: ID, patch: Partial<Pick<MaintenanceReminder,
    "title" | "dueAtDate" | "dueAtMileageKm" | "componentId" | "estimatedCostMinorUnits" | "currency" | "notes" | "status"
  >>) => void;
  deleteReminder: (id: ID) => void;

  updateMileage: (
    vehicleId: ID,
    mileageKm: number,
    source?: MileageEntry["source"],
    date?: string,
  ) => MileageEntry;

  reset: () => void;
}

const garageState: StateCreator<GarageState> =
    (set, get) => ({
      ...emptyGarage(),
      ownerId: null,

      addVehicle: (input) => {
        const vehicle: Vehicle = {
          ...input,
          id: uid(),
          createdAt: now(),
          updatedAt: now(),
        };
        // No reading yet means no history entry: unknown is not zero.
        const mileageEntries: MileageEntry[] =
          vehicle.currentMileageKm !== undefined
            ? [{ id: uid(), vehicleId: vehicle.id, mileageKm: vehicle.currentMileageKm, date: now(), source: "owner" }]
            : [];
        set((s) => ({
          vehicles: [...s.vehicles, vehicle],
          mileageHistory: [...s.mileageHistory, ...mileageEntries],
          lastViewedVehicleId: vehicle.id,
        }));
        return vehicle;
      },

      updateVehicle: (id, patch) => {
        set((s) => {
          const current = s.vehicles.find((vehicle) => vehicle.id === id);
          if (!current) return s;
          const date = now();
          const mileage = patch.currentMileageKm;
          const entry: MileageEntry | undefined = mileage !== undefined && mileage !== current.currentMileageKm
            ? { id: uid(), vehicleId: id, mileageKm: mileage, date, source: "owner" } : undefined;
          return {
            vehicles: s.vehicles.map((vehicle) => vehicle.id === id ? { ...vehicle, ...patch, updatedAt: date } : vehicle),
            mileageHistory: entry ? [...s.mileageHistory, entry] : s.mileageHistory,
          };
        });
      },

      deleteVehicle: (id) => {
        set((s) => {
          const keepVehicle = (x: { vehicleId?: ID } | { id: ID }) =>
            "vehicleId" in x ? x.vehicleId !== id : true;
          const sysIds = new Set(
            s.systems.filter((x) => x.vehicleId === id).map((x) => x.id),
          );
          const compIds = new Set(
            s.components.filter((x) => x.vehicleId === id).map((x) => x.id),
          );
          return {
            vehicles: s.vehicles.filter((v) => v.id !== id),
            systems: s.systems.filter(keepVehicle),
            components: s.components.filter(keepVehicle),
            installedParts: s.installedParts.filter(
              (p) => !compIds.has(p.componentId),
            ),
            events: s.events.filter(keepVehicle),
            mileageHistory: s.mileageHistory.filter(keepVehicle),
            inspections: s.inspections.filter(
              (i) => !compIds.has(i.componentId),
            ),
            reminders: s.reminders.filter(keepVehicle),
            lastViewedVehicleId:
              s.lastViewedVehicleId === id ? null : s.lastViewedVehicleId,
          };
        });
      },

      setLastViewedVehicle: (id) => set({ lastViewedVehicleId: id }),

      addSystem: (input) => {
        const sortOrder =
          input.sortOrder ??
          get().systems.filter((s) => s.vehicleId === input.vehicleId).length;
        const system: VehicleSystem = {
          ...input,
          id: uid(),
          isArchived: false,
          sortOrder,
        };
        set((s) => ({ systems: [...s.systems, system] }));
        return system;
      },

      archiveSystem: (id) => {
        set((s) => ({
          systems: s.systems.map((x) =>
            x.id === id ? { ...x, isArchived: true } : x,
          ),
        }));
      },

      addComponent: (input) => {
        const component: Component = {
          ...input,
          id: uid(),
          isArchived: false,
        };
        set((s) => ({ components: [...s.components, component] }));
        return component;
      },

      updateComponent: (id, patch) => {
        set((s) => ({
          components: s.components.map((c) =>
            c.id === id ? { ...c, ...patch } : c,
          ),
        }));
      },

      archiveComponent: (id) => {
        set((s) => ({
          components: s.components.map((c) =>
            c.id === id ? { ...c, isArchived: true } : c,
          ),
        }));
      },

      renameComponent: (id, raw) => {
        const name = raw.trim().replace(/\s+/g, " ");
        if (!name) return tr().records.err.name;
        if (name.length > 80) return tr().records.err.nameTooLong;
        const st = get();
        const component = st.components.find((c) => c.id === id);
        if (!component) return tr().records.err.partNotFound;
        if (name === component.name) return null;
        const siblings = st.components.filter(
          (c) => c.id !== id && c.vehicleId === component.vehicleId,
        );
        if (findComponentByName(siblings, name, component.systemId, component)) {
          return tr().records.err.duplicatePart;
        }
        set((s) => ({
          components: s.components.map((c) => (c.id === id ? { ...c, name } : c)),
        }));
        return null;
      },

      setComponentPosition: (id, position) => {
        const st = get();
        const component = st.components.find((c) => c.id === id);
        if (!component) return tr().records.err.partNotFound;
        const siblings = st.components.filter(
          (c) => c.id !== id && c.vehicleId === component.vehicleId,
        );
        if (findComponentByName(siblings, component.name, component.systemId, position)) {
          return tr().records.err.duplicatePosition;
        }
        set((s) => ({
          components: s.components.map((c) => {
            if (c.id !== id) return c;
            const { axle: _a, side: _s, ...rest } = c;
            return {
              ...rest,
              ...(position.axle ? { axle: position.axle } : {}),
              ...(position.side ? { side: position.side } : {}),
            };
          }),
        }));
        return null;
      },

      deleteComponent: (id) => {
        set((s) => {
          const partIds = new Set(
            s.installedParts.filter((p) => p.componentId === id).map((p) => p.id),
          );
          const events = s.events
            .filter((e) => !(e.componentIds.includes(id) && e.componentIds.length === 1))
            .map((e) => {
              if (!e.componentIds.includes(id)) return e;
              const rest = { ...e, componentIds: e.componentIds.filter((c) => c !== id) };
              if (e.installedPartId && partIds.has(e.installedPartId)) delete rest.installedPartId;
              return rest;
            });
          return {
            components: s.components.filter((c) => c.id !== id),
            installedParts: s.installedParts.filter((p) => p.componentId !== id),
            inspections: s.inspections.filter((i) => i.componentId !== id),
            reminders: s.reminders.filter((r) => r.componentId !== id),
            events,
          };
        });
      },

      addInstalledPart: (input) => {
        const part: InstalledPart = { ...input, id: uid() };
        set((s) => ({ installedParts: [...s.installedParts, part] }));
        return part;
      },


      updateInstalledPart: (id, patch) => {
        set((s) => ({
          installedParts: s.installedParts.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        }));
      },

      addEvent: (input) => {
        const event: MaintenanceEvent = { ...input, id: uid() };
        set((s) => ({ events: [...s.events, event] }));
        return event;
      },

      deleteEvent: (id) => {
        set((s) => {
          const event = s.events.find((e) => e.id === id);
          if (!event) return {};
          let installedParts = s.installedParts;
          const part = event.installedPartId
            ? s.installedParts.find((p) => p.id === event.installedPartId)
            : undefined;
          if (part) {
            installedParts = installedParts.filter((p) => p.id !== part.id);
            const wasActive = !part.removedAtDate && part.removedAtMileageKm === undefined;
            const previous = wasActive ? retiredBy(part, installedParts) : undefined;
            if (previous) {
              installedParts = installedParts.map((p) =>
                p.id === previous.id
                  ? { ...p, removedAtDate: undefined, removedAtMileageKm: undefined }
                  : p,
              );
            }
          }
          const inspections =
            event.type === "inspection"
              ? s.inspections.filter(
                  (i) =>
                    !(
                      event.componentIds.includes(i.componentId) &&
                      i.date === event.date &&
                      i.mileageKm === event.mileageKm
                    ),
                )
              : s.inspections;
          return {
            events: s.events.filter((e) => e.id !== id),
            installedParts,
            inspections,
          };
        });
      },

      updateEvent: (id, patch) => {
        const fail = (error: string): AddRecordResult => ({ ok: false, error });
        const st = get();
        const event = st.events.find((e) => e.id === id);
        if (!event) return fail(tr().records.err.recordNotFound);
        const vehicle = st.vehicles.find((v) => v.id === event.vehicleId);
        if (!vehicle) return fail(tr().records.err.vehicleNotFound);
        if (!patch.date) return fail(tr().records.err.date);
        const mileage = patch.mileageKm;
        if (mileage !== undefined && (!Number.isFinite(mileage) || mileage < 0)) {
          return fail(tr().common.mileageDigits);
        }
        if (event.type !== "observation" && mileage === undefined) return fail(tr().records.err.mileage);
        if (mileage !== undefined && vehicle.currentMileageKm !== undefined && mileage > vehicle.currentMileageKm) {
          return fail(tr().records.err.mileageAbove(formatKm(vehicle.currentMileageKm)));
        }
        const notes = patch.notes?.trim() || undefined;
        if (event.type === "observation" && !notes) return fail(tr().records.err.noteText);

        const part = event.installedPartId
          ? st.installedParts.find((p) => p.id === event.installedPartId)
          : undefined;
        const previous = part ? retiredBy(part, st.installedParts) : undefined;
        if (
          previous?.installedAtMileageKm !== undefined &&
          mileage !== undefined &&
          mileage < previous.installedAtMileageKm
        ) {
          return fail(
            tr().records.err.mileageBelowPrevious(formatKm(previous.installedAtMileageKm)),
          );
        }

        const next: MaintenanceEvent = {
          ...event,
          date: patch.date,
          mileageKm: mileage,
          costMinorUnits: patch.costMinorUnits,
          currency: patch.costMinorUnits !== undefined ? patch.currency : undefined,
          notes,
        };
        // The record and the installation it created describe one moment; keep them in step.
        set((s) => ({
          events: s.events.map((e) => (e.id === id ? next : e)),
          installedParts: s.installedParts.map((p) => {
            if (part && p.id === part.id) {
              return { ...p, installedAtDate: next.date, installedAtMileageKm: mileage, notes };
            }
            if (previous && p.id === previous.id) {
              return { ...p, removedAtDate: next.date, removedAtMileageKm: mileage };
            }
            return p;
          }),
          inspections:
            event.type === "inspection"
              ? s.inspections.map((i) =>
                  event.componentIds.includes(i.componentId) &&
                  i.date === event.date &&
                  i.mileageKm === event.mileageKm
                    ? { ...i, date: next.date, mileageKm: mileage, notes }
                    : i,
                )
              : s.inspections,
        }));
        return { ok: true, event: next };
      },

      addRecord: (input) => {
        const fail = (error: string): AddRecordResult => ({ ok: false, error });
        const st = get();
        const vehicle = st.vehicles.find((v) => v.id === input.vehicleId);
        if (!vehicle) return fail(tr().records.err.vehicleNotFound);
        if (!input.date) return fail(tr().records.err.date);
        const mileage = input.mileageKm;
        if (mileage !== undefined && (!Number.isFinite(mileage) || mileage < 0)) {
          return fail(tr().common.mileageDigits);
        }
        if (input.type !== "observation" && mileage === undefined) {
          return fail(tr().records.err.mileage);
        }
        const notes = input.notes?.trim() || undefined;
        if (input.type === "observation" && !notes) return fail(tr().records.err.noteText);

        let component: Component | undefined;
        let created: Component | undefined;
        if (input.newComponent) {
          if (input.type === "observation") {
            return fail(tr().records.err.noteNoComponent);
          }
          const name = input.newComponent.name.trim();
          if (!name) return fail(tr().records.err.componentName);
          const system = st.systems.find(
            (x) =>
              x.id === input.newComponent!.systemId &&
              x.vehicleId === vehicle.id &&
              !x.isArchived,
          );
          if (!system) return fail(tr().records.err.vehicleSystem);
          const vehicleComponents = st.components.filter((c) => c.vehicleId === vehicle.id);
          // Position only for systems that have one, and never for fluids.
          const positioned = POSITIONED_CATEGORIES.includes(system.category) && !input.newComponent.fluid;
          const position = positioned
            ? { axle: input.newComponent.axle, side: input.newComponent.side }
            : {};
          if (findComponentByName(vehicleComponents, name, system.id, position)) {
            return fail(tr().records.err.duplicateComponent);
          }
          const fluid = input.newComponent.fluid;
          if (fluid !== undefined) {
            if (!FLUIDS.some((f) => f.key === fluid)) return fail(tr().records.err.unknownFluid);
            if (vehicleComponents.some((c) => c.fluid === fluid && !c.isArchived)) {
              return fail(tr().records.err.fluidExists);
            }
          }
          created = {
            id: uid(),
            vehicleId: vehicle.id,
            systemId: system.id,
            name,
            kind: fluid ? "consumable" : kindForNewComponent(input.type, !!input.resource),
            ...(fluid ? { fluid } : {}),
            ...(position.axle ? { axle: position.axle } : {}),
            ...(position.side ? { side: position.side } : {}),
            isArchived: false,
          };
          component = created;
        } else if (input.componentId) {
          component = st.components.find(
            (c) =>
              c.id === input.componentId && c.vehicleId === vehicle.id && !c.isArchived,
          );
          if (!component) return fail(tr().records.err.componentNotFound);
        }
        if (input.type !== "observation" && !component) return fail(tr().records.err.component);

        let newPart: InstalledPart | undefined;
        let prevPart: InstalledPart | undefined;
        if (installsPart(input.type) && component) {
          prevPart = created ? undefined : findActiveInstalledPart(component.id, st.installedParts);
          if (
            prevPart?.installedAtMileageKm !== undefined &&
            mileage !== undefined &&
            mileage < prevPart.installedAtMileageKm
          ) {
            return fail(
              tr().records.err.mileageBelowPreviousCheck(formatKm(prevPart.installedAtMileageKm)),
            );
          }
          newPart = {
            id: uid(),
            componentId: component.id,
            installedAtMileageKm: mileage,
            installedAtDate: input.date,
            expectedLifeKm: input.resource?.expectedLifeKm,
            expectedLifeDays: input.resource?.expectedLifeDays,
            notes,
          };
        }

        const event: MaintenanceEvent = {
          id: uid(),
          vehicleId: vehicle.id,
          type: input.type,
          date: input.date,
          mileageKm: mileage,
          componentIds: component ? [component.id] : [],
          installedPartId: newPart?.id,
          costMinorUnits: input.costMinorUnits,
          currency: input.costMinorUnits !== undefined ? input.currency : undefined,
          notes,
        };

        const inspection: ComponentInspection | undefined =
          input.type === "inspection" && input.condition && component
            ? {
                id: uid(),
                componentId: component.id,
                date: input.date,
                mileageKm: mileage,
                condition: input.condition,
                notes,
              }
            : undefined;

        // One set() so a record never lands half-written.
        set((s) => ({
          components: created ? [...s.components, created] : s.components,
          installedParts: newPart
            ? [
                ...s.installedParts.map((p) =>
                  p.id === prevPart?.id
                    ? { ...p, removedAtMileageKm: mileage, removedAtDate: input.date }
                    : p,
                ),
                newPart,
              ]
            : s.installedParts,
          events: [...s.events, event],
          inspections: inspection ? [...s.inspections, inspection] : s.inspections,
        }));
        return { ok: true, event };
      },

      addReminder: (input) => {
        const reminder: MaintenanceReminder = { ...input, id: uid(), status: "open", priority: "normal" };
        set((s) => ({ reminders: [...s.reminders, reminder] }));
        return reminder;
      },

      updateReminder: (id, patch) => {
        set((s) => ({
          reminders: s.reminders.map((reminder) => reminder.id === id ? { ...reminder, ...patch } : reminder),
        }));
      },

      deleteReminder: (id) => {
        set((s) => ({ reminders: s.reminders.filter((reminder) => reminder.id !== id) }));
      },

      updateMileage: (vehicleId, mileageKm, source = "owner", date) => {
        const entry: MileageEntry = {
          id: uid(),
          vehicleId,
          mileageKm,
          date: date ?? now(),
          source,
        };
        set((s) => ({
          mileageHistory: [...s.mileageHistory, entry],
          vehicles: s.vehicles.map((v) =>
            v.id === vehicleId
              ? { ...v, currentMileageKm: mileageKm, updatedAt: now() }
              : v,
          ),
        }));
        return entry;
      },

      reset: () => set(emptyGarage()),
    });

export const useGarage = create<GarageState>()(
  persist(garageState, {
      name: "carvisio.garage.v1",
      version: SCHEMA_VERSION,
      storage: createJSONStorage(() => {
        moveLegacyStorage(localStorage);
        return localStorage;
      }),
      migrate: (persisted, from) => {
        if (from === SCHEMA_VERSION) return persisted as GarageData;
        return { ...emptyGarage(), ...(persisted as object) };
      },
    },
  ),
);

export function createScopedGarage(snapshot?: GarageSnapshot) {
  const store = createStore<GarageState>()(garageState);
  if (snapshot) store.setState(snapshot);
  return store;
}

export const GarageStoreContext = createContext<ReturnType<typeof createScopedGarage> | null>(null);

export function useGarageStore() {
  return useContext(GarageStoreContext) ?? useGarage;
}

export function useCarGarage<T>(selector: (state: GarageState) => T): T {
  return useStore(useGarageStore(), selector);
}

export function useHydrated(): boolean {
  if (typeof window === "undefined") return false;
  return (useGarage.persist?.hasHydrated?.() as boolean) ?? true;
}
