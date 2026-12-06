import type { VehicleHealthInput } from "./compute";
import type { GarageData, ID, Vehicle } from "./types";

// Client for the Go API (server/). The API lives on its own domain
// (api.carvisio.pro), so every call is cross-origin and carries the session
// cookie with credentials: "include".

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.NODE_ENV === "production" ? "https://api.carvisio.pro" : "http://localhost:8080");

export type User = {
  id: string;
  email: string;
  createdAt: string;
};

export type PushPreferences = {
  replacement: boolean;
  plans: boolean;
  mileage: boolean;
  mileageDays: number;
  family: boolean;
};

export type PushDeviceInput = {
  userId: string;
  installationId: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  locale: "ru" | "en";
  timeZone: string;
};

// status 0 means no answer came back (offline, DNS, CORS, 15 s timeout).
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// The garage as the server keeps it: GarageData without the browser-only
// fields (schema version, last viewed car).
export type GarageCollection =
  | "vehicles"
  | "systems"
  | "components"
  | "installedParts"
  | "events"
  | "mileageHistory"
  | "inspections"
  | "reminders";
export type GarageSnapshot = Pick<GarageData, GarageCollection>;
export type FamilyCard = Pick<Vehicle, "id" | "name" | "make" | "model">;
export type FamilyVehicleCard = FamilyCard & Pick<Vehicle, "year" | "bodyType" | "currentMileageKm"> & {
  healthInputs?: VehicleHealthInput[];
};
export type FamilyList = { vehicles: FamilyVehicleCard[] };
export type FamilyView = { garage: GarageSnapshot; version: string };
export type VehicleView = GarageSnapshot & { guest?: true };

// One batch of writes, applied by the server all or nothing. merge keeps
// the account's version of any record that already exists there.
export type GarageChanges = {
  merge?: boolean;
  upsert: Partial<GarageSnapshot>;
  delete: Partial<Record<GarageCollection, ID[]>>;
};

async function request<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
  timeoutMs = 15_000,
  options?: Pick<RequestInit, "credentials" | "keepalive">,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method,
      credentials: "include",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      // A hung API should end in an error, not in "Входим…" forever.
      signal: AbortSignal.timeout(timeoutMs),
      ...options,
    });
  } catch {
    throw new ApiError(0, "network error");
  }

  if (res.status === 204) return undefined as T;
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : res.statusText;
    throw new ApiError(res.status, message);
  }
  return data as T;
}

export type FeedbackInput = {
  message: string;
  email?: string;
  page?: string;
  appVersion?: string;
  website?: string; // honeypot, always empty from a person
};

export type GuestVehicleFields = Pick<Vehicle,
  "make" | "model" | "year" | "fuelType" | "engine" | "bodyType" | "vin" | "currentMileageKm"
>;
export type GuestVehicleSubmission = GuestVehicleFields & { submissionId: ID };
export type GuestJournalSubmission = {
  submissionId: ID;
  revision: number;
  garage: GarageSnapshot;
};
export type GuestVehiclePage = {
  vehicles: (GuestVehicleFields & { id: number; vehicleId?: ID; receivedAt: string })[];
  nextBefore?: number;
};

export const api = {
  me: () => request<User>("GET", "/api/me"),
  register: (email: string, password: string) =>
    request<User>("POST", "/api/auth/register", { email, password }),
  login: (email: string, password: string) =>
    request<User>("POST", "/api/auth/login", { email, password }),
  requestEmailCode: (email: string) =>
    request<{ challenge: string }>("POST", "/api/auth/email-code/request", { email }),
  verifyEmailCode: (challenge: string, code: string) =>
    request<User>("POST", "/api/auth/email-code/verify", { challenge, code }),
  googleSignInStatus: () => request<{ enabled: boolean }>("GET", "/api/auth/google/status"),
  linkGoogle: (email: string, password: string) =>
    request<User>("POST", "/api/auth/google/link", { email, password }),
  logout: () => request<void>("POST", "/api/auth/logout"),
  pushConfig: () => request<{ publicKey: string }>("GET", "/api/push/config"),
  pushStatus: (installationId: string) =>
    request<{ active: boolean }>("GET", `/api/push/subscription?installationId=${encodeURIComponent(installationId)}`),
  savePushDevice: (input: PushDeviceInput) => request<void>("PUT", "/api/push/subscription", input),
  removePushDevice: (installationId: string) => request<void>("DELETE", "/api/push/subscription", { installationId }, 5_000),
  sendTestPush: (installationId: string) => request<void>("POST", "/api/push/test", { installationId }),
  pushPreferences: () => request<PushPreferences>("GET", "/api/push/preferences"),
  savePushPreferences: (userId: string, input: PushPreferences) =>
    request<PushPreferences>("PUT", "/api/push/preferences", { ...input, userId }),
  forgotPassword: (email: string) => request<void>("POST", "/api/auth/password/forgot", { email }),
  resetPassword: (token: string, password: string) =>
    request<User>("POST", "/api/auth/password/reset", { token, password }),
  family: () => request<FamilyList>("GET", "/api/family"),
  familyInviteStatus: (vehicleId: ID) =>
    request<{ state: "unshared" | "pending" | "shared"; token?: string }>("GET", `/api/family/invites/${encodeURIComponent(vehicleId)}`),
  createFamilyInvite: (vehicleId: ID) => request<{ token: string }>("POST", "/api/family/invites", { vehicleId }),
  previewFamilyInvite: (token: string) =>
    request<{ vehicle: Omit<FamilyCard, "id"> }>("POST", "/api/family/preview", { token }),
  acceptFamilyInvite: (token: string) => request<{ id: ID }>("POST", "/api/family/accept", { token }),
  revokeFamilyAccess: (vehicleId: ID) => request<void>("POST", "/api/family/revoke", { vehicleId }),
  familyVehicle: (id: ID) => request<FamilyView>("GET", `/api/family/vehicles/${encodeURIComponent(id)}`),
  applyFamilyChanges: (id: ID, version: string, changes: GarageChanges) =>
    request<FamilyView>("POST", `/api/family/vehicles/${encodeURIComponent(id)}/changes`, { version, changes }),
  leaveFamilyVehicle: (id: ID) => request<void>("POST", `/api/family/vehicles/${encodeURIComponent(id)}/leave`),
  garage: () => request<GarageSnapshot>("GET", "/api/garage"),
  otherVehicle: (id: ID) => request<VehicleView>("GET", `/api/garage/vehicles/${encodeURIComponent(id)}`),
  submitGuestVehicle: (input: GuestVehicleSubmission) =>
    request<void>("POST", "/api/garage/guest-vehicles", input, undefined, { credentials: "omit", keepalive: true }),
  submitGuestJournal: (input: GuestJournalSubmission) =>
    request<void>("POST", "/api/garage/guest-vehicles/snapshot", input, undefined, { credentials: "omit" }),
  guestVehicles: (before?: number) =>
    request<GuestVehiclePage>("GET", `/api/garage/guest-vehicles${before === undefined ? "" : `?before=${before}`}`),
  guestVehicle: (id: string) =>
    request<GarageSnapshot>("GET", `/api/garage/guest-vehicles/${encodeURIComponent(id)}`),
  // A first import carries a whole garage: give it longer than a click.
  applyGarageChanges: (changes: GarageChanges, timeoutMs?: number) =>
    request<void>("POST", "/api/garage/changes", changes, timeoutMs),
  feedback: (input: FeedbackInput) => request<void>("POST", "/api/feedback", input),
};
