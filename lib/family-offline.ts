import { ApiError, type FamilyList, type FamilyView } from "./api";
import type { ID } from "./types";

const prefix = (userId: ID) => `carvisio.family-cache.v1.${userId}.`;
const listKey = (userId: ID) => `${prefix(userId)}list`;
const viewPrefix = (userId: ID) => `${prefix(userId)}car.`;

function read<T>(key: string): T | undefined {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? undefined;
  } catch {
    return undefined;
  }
}

function removeEntries(keyPrefix: string, keep = new Set<string>()) {
  for (let index = localStorage.length - 1; index >= 0; index--) {
    const key = localStorage.key(index);
    if (key?.startsWith(keyPrefix) && !keep.has(key)) localStorage.removeItem(key);
  }
}

export function familyAccessLost(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

export function familyConnectionFailed(error: unknown) {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500);
}

export function savedFamilyList(userId: ID) {
  return read<FamilyList>(listKey(userId));
}

export function cacheFamilyList(userId: ID, list: FamilyList) {
  try {
    const allowed = new Set(list.vehicles.map(({ id }) => viewPrefix(userId) + id));
    removeEntries(viewPrefix(userId), allowed);
    localStorage.setItem(listKey(userId), JSON.stringify(list));
  } catch {}
}

export function savedFamilyView(userId: ID, accessId: ID) {
  return read<FamilyView>(viewPrefix(userId) + accessId);
}

export function cacheFamilyView(userId: ID, accessId: ID, view: FamilyView) {
  try {
    localStorage.setItem(viewPrefix(userId) + accessId, JSON.stringify(view));
  } catch {}
}

export function forgetFamilyCar(userId: ID, accessId: ID) {
  try {
    localStorage.removeItem(viewPrefix(userId) + accessId);
    const list = savedFamilyList(userId);
    if (list) cacheFamilyList(userId, { vehicles: list.vehicles.filter(({ id }) => id !== accessId) });
  } catch {}
}

export function clearFamilyCache(userId: ID) {
  try { removeEntries(prefix(userId)); } catch {}
}
