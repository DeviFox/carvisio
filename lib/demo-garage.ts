import { createScopedGarage } from "./store";
import type { Messages } from "./i18n";

export const DEMO_PATH = "/demo/";
export const DEMO_HELP_TOPICS = ["systems", "replacement", "mileage", "repeat", "report", "inspection"] as const;
export type DemoHelpTopic = (typeof DEMO_HELP_TOPICS)[number];
export const DEMO_OIL = { changedAtKm: 77000, intervalKm: 10000, costMinorUnits: 450000, currency: "RUB" };
export const DEMO_TYRES = { installedAtKm: 70000, intervalKm: 30000 };
export const DEMO_MILEAGE_KM = 88400;

export function readDemoHelpTopic(value: string | null): DemoHelpTopic | undefined {
  return DEMO_HELP_TOPICS.find((topic) => topic === value);
}

export function createDemoGarage(t: Messages) {
  const store = createScopedGarage();
  const garage = store.getState();
  const vehicle = garage.addVehicle({
    name: "DeLorean DMC-12",
    make: "DeLorean",
    model: "DMC-12",
    year: 1981,
    fuelType: "gasoline",
    engine: "2.85 V6",
    bodyType: "coupe",
    currentMileageKm: DEMO_MILEAGE_KM,
    units: "km",
    isDemo: true,
  });
  const vehicleId = vehicle.id;
  const { demo } = t.garage;
  const names = t.common.systemName;
  const engine = garage.addSystem({ vehicleId, category: "engine", name: names.engine });
  const brakes = garage.addSystem({ vehicleId, category: "brakes", name: names.brakes });
  const tires = garage.addSystem({ vehicleId, category: "tires", name: names.tires });
  const cooling = garage.addSystem({ vehicleId, category: "cooling", name: names.cooling });

  function daysAgo(days: number) {
    return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  }

  const oilChange = garage.addRecord({
    vehicleId,
    type: "replacement",
    date: daysAgo(95),
    mileageKm: DEMO_OIL.changedAtKm,
    newComponent: { systemId: engine.id, name: t.common.fluidName.engine_oil },
    resource: { expectedLifeKm: DEMO_OIL.intervalKm },
    costMinorUnits: DEMO_OIL.costMinorUnits,
    currency: DEMO_OIL.currency,
  });
  const replacement = garage.addRecord({
    vehicleId,
    type: "replacement",
    date: daysAgo(250),
    mileageKm: 60000,
    newComponent: { systemId: brakes.id, name: demo.pads, axle: "front" },
    resource: { expectedLifeKm: 30000 },
    costMinorUnits: 920000,
    currency: "RUB",
    notes: demo.padsNote,
  });
  garage.addRecord({
    vehicleId,
    type: "repair",
    date: daysAgo(40),
    mileageKm: 86700,
    newComponent: { systemId: cooling.id, name: demo.fan },
    costMinorUnits: 380000,
    currency: "RUB",
    notes: demo.fanNote,
  });
  const tyreChange = garage.addRecord({
    vehicleId,
    type: "replacement",
    date: daysAgo(170),
    mileageKm: DEMO_TYRES.installedAtKm,
    newComponent: { systemId: tires.id, name: demo.tires },
    resource: { expectedLifeKm: DEMO_TYRES.intervalKm },
  });
  if (!tyreChange.ok) throw new Error(tyreChange.error);
  const tyreComponentId = tyreChange.event.componentIds[0];
  garage.addRecord({
    vehicleId,
    type: "inspection",
    date: daysAgo(9),
    mileageKm: 88100,
    componentId: tyreComponentId,
    condition: "good",
    notes: demo.tiresNote,
  });

  if (!replacement.ok) throw new Error(replacement.error);
  if (!oilChange.ok) throw new Error(oilChange.error);
  return { store, vehicle, oilComponentId: oilChange.event.componentIds[0], tyreComponentId };
}
