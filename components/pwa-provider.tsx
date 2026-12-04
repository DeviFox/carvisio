"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

const InstallContext = createContext<(() => void) | null>(null);

export function useInstallPrompt() {
  return useContext(InstallContext);
}

export default function PwaProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);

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

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch((error) => {
        console.warn("Could not register the Carvisio service worker", error);
      });
    }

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

  return <InstallContext.Provider value={install}>{children}</InstallContext.Provider>;
}
