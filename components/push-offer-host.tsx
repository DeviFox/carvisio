"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { dismissPushOffer, usePushOffer } from "@/lib/push-offer";
import { useSync } from "@/lib/sync";
import PushSettings, { resumePushSetupKey } from "./push-settings";

export default function PushOfferHost() {
  const requested = usePushOffer((state) => state.requested);
  const status = useAuth((state) => state.status);
  const importOffer = useSync((state) => state.offer);
  const path = usePathname();
  const inGarage = path === "/" || path === "/car/" || path === "/car";

  useEffect(() => {
    if (!inGarage || status !== "user" || importOffer) return;
    try {
      if (!sessionStorage.getItem(resumePushSetupKey)) return;
      sessionStorage.removeItem(resumePushSetupKey);
      usePushOffer.setState({ requested: true });
    } catch {}
  }, [inGarage, status, importOffer]);

  return requested && status !== "unknown" && inGarage && !importOffer
    ? <PushSettings offer onClose={dismissPushOffer} /> : null;
}
