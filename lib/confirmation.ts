"use client";

type Confirmation = {
  message: string;
  confirmLabel: string;
  resolve: (accepted: boolean) => void;
};

let pending: Confirmation | null = null;
const listeners = new Set<() => void>();

export function subscribeToConfirmation(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getConfirmation() {
  return pending;
}

export function confirmAction(message: string, confirmLabel: string): Promise<boolean> {
  if (pending) return Promise.resolve(false);
  return new Promise((resolve) => {
    pending = { message, confirmLabel, resolve };
    listeners.forEach((listener) => listener());
  });
}

export function settleConfirmation(request: Confirmation, accepted: boolean) {
  if (pending !== request) return;
  pending = null;
  listeners.forEach((listener) => listener());
  request.resolve(accepted);
}
