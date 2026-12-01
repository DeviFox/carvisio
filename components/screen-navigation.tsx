"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState, useTransition, type ComponentProps, type ReactNode } from "react";
import GarageLoader from "./garage-loader";

type ScreenRouter = Pick<ReturnType<typeof useRouter>, "push" | "replace">;
type Navigation = {
  router: ScreenRouter;
  trackLink: () => () => void;
};

const NavigationContext = createContext<Navigation | null>(null);

function useNavigation() {
  const navigation = useContext(NavigationContext);
  if (!navigation) throw new Error("Screen navigation requires a NavigationProvider");
  return navigation;
}

export function NavigationProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [routing, startTransition] = useTransition();
  const [pendingLinks, setPendingLinks] = useState(0);
  const navigation = useMemo<Navigation>(() => ({
    router: {
      push: (href, options) => startTransition(() => router.push(href, options)),
      replace: (href, options) => startTransition(() => router.replace(href, options)),
    },
    trackLink: () => {
      setPendingLinks((count) => count + 1);
      return () => setPendingLinks((count) => count - 1);
    },
  }), [router, startTransition]);

  return (
    <NavigationContext.Provider value={navigation}>
      {children}
      {(routing || pendingLinks > 0) && <GarageLoader variant="navigation" />}
    </NavigationContext.Provider>
  );
}

export function useScreenRouter() {
  return useNavigation().router;
}

function PendingLink() {
  const { pending } = useLinkStatus();
  const { trackLink } = useNavigation();
  useEffect(() => {
    if (pending) return trackLink();
  }, [pending, trackLink]);
  return null;
}

export function ScreenLink({ children, loadingIndicator = "navigation", ...props }: Omit<ComponentProps<typeof Link>, "legacyBehavior"> & {
  loadingIndicator?: "navigation" | "page";
}) {
  return (
    <Link {...props}>
      {children}
      {loadingIndicator === "navigation" && <PendingLink />}
    </Link>
  );
}
