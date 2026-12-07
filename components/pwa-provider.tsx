"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { startPwaUpdates, type PwaUpdateState } from "@/lib/pwa-update";
import PwaUpdateNotice from "./pwa-update-notice";

interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

const InstallContext = createContext<(() => void) | null>(null);

export function useInstallPrompt() {
  return useContext(InstallContext);
}

export default function PwaProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [updateState, setUpdateState] = useState<PwaUpdateState>({ status: "idle" });
  const [pullDistance, setPullDistance] = useState(0);
  const updates = useRef<ReturnType<typeof startPwaUpdates> | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const controller = startPwaUpdates(setUpdateState, setPullDistance);
    updates.current = controller;
    return () => {
      updates.current = null;
      controller.dispose();
    };
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;

    function onInstallPrompt(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    }

    function onInstalled() {
      setPrompt(null);
    }

    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = prompt ? () => {
    void prompt.prompt().catch((error) => {
      console.warn("Could not open the Carvisio install prompt", error);
    });
    setPrompt(null);
  } : null;

  return (
    <InstallContext.Provider value={install}>
      {children}
      <PwaUpdateNotice state={updateState} pullDistance={pullDistance} onUpdate={() => updates.current?.apply()} onDismiss={() => updates.current?.dismiss()} />
    </InstallContext.Provider>
  );
}
