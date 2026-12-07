"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type ComponentProps, type ReactNode } from "react";
import { afterModalHistory } from "@/lib/use-modal";
import GarageLoader from "./garage-loader";

type Direction = "forward" | "back";
type ScreenOptions = { scroll?: boolean; direction?: Direction };
type ScreenEntry = { index: number; pathname: string; from?: string };
type ScrollPosition = { left: number; top: number };
type ScreenRouter = {
  push: (href: string, options?: ScreenOptions) => void;
  replace: (href: string, options?: ScreenOptions) => void;
  backTo: (href: string) => void;
};
type Navigation = {
  router: ScreenRouter;
  markNavigation: (direction?: Direction, replace?: boolean) => void;
  trackLink: () => () => void;
};

const NavigationContext = createContext<Navigation | null>(null);

function screenEntry(): ScreenEntry | undefined {
  const entry = window.history.state?.carvisioScreen as ScreenEntry | undefined;
  if (entry?.pathname === window.location.pathname) return entry;
}

function restoreScroll(position: ScrollPosition) {
  function apply() {
    const root = document.documentElement;
    if (root.hasAttribute("data-modal-open") || root.scrollHeight - root.clientHeight + 1 < position.top) return false;
    window.scrollTo({ ...position, behavior: "instant" });
    return true;
  }

  // Next and the browser can restore focus/scroll during this commit as well.
  // If the screen is still loading, wait for the real content to fit the offset.
  const stop = new AbortController();
  const resize = new ResizeObserver(() => { if (apply()) stop.abort(); });
  const frame = requestAnimationFrame(() => {
    if (apply()) stop.abort();
    else resize.observe(document.body);
  });
  for (const event of ["pointerdown", "wheel", "keydown"]) {
    window.addEventListener(event, () => stop.abort(), { passive: true, signal: stop.signal });
  }
  stop.signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
  });
  return () => stop.abort();
}

function useNavigation() {
  const navigation = useContext(NavigationContext);
  if (!navigation) throw new Error("Screen navigation requires a NavigationProvider");
  return navigation;
}

export function NavigationProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [routing, startTransition] = useTransition();
  const [pendingLinks, setPendingLinks] = useState(0);
  const lastScreen = useRef<ScreenEntry | null>(null);
  const nextScreen = useRef<{ direction: Direction; replace: boolean } | null>(null);
  const scrollPositions = useRef(new Map<number, ScrollPosition>());

  const rememberScroll = useCallback(() => {
    const current = screenEntry();
    if (!current || current.index !== lastScreen.current?.index || document.documentElement.hasAttribute("data-modal-open")) return;
    scrollPositions.current.set(current.index, { left: window.scrollX, top: window.scrollY });
  }, []);

  const navigation = useMemo<Navigation>(() => {
    function markNavigation(direction: Direction = "forward", replace = false) {
      rememberScroll();
      nextScreen.current = { direction, replace };
    }

    function tryBack(href: string) {
      const current = screenEntry();
      const target = new URL(href, window.location.href);
      if (current?.from === undefined || target.origin !== window.location.origin || current.from !== target.pathname.replace(/\/$/, "")) return false;
      rememberScroll();
      router.back();
      return true;
    }

    function navigate(method: "push" | "replace", href: string, { direction, scroll }: ScreenOptions = {}) {
      afterModalHistory(() => {
        markNavigation(direction, method === "replace");
        startTransition(() => router[method](href, { scroll }));
      });
    }

    return {
      router: {
        push: (href, options) => navigate("push", href, options),
        replace: (href, options) => navigate("replace", href, options),
        backTo: (href) => afterModalHistory(() => {
          if (tryBack(href)) return;
          markNavigation("back", true);
          startTransition(() => router.replace(href));
        }),
      },
      markNavigation,
      trackLink: () => {
        setPendingLinks((count) => count + 1);
        return () => setPendingLinks((count) => count - 1);
      },
    };
  }, [rememberScroll, router, startTransition]);

  useEffect(() => {
    function onPopState() { nextScreen.current = null; }
    window.addEventListener("popstate", onPopState);
    window.addEventListener("scroll", rememberScroll, { passive: true });
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("scroll", rememberScroll);
    };
  }, [rememberScroll]);

  useLayoutEffect(() => {
    if (!pathname || lastScreen.current?.pathname === window.location.pathname) return;
    const previous = lastScreen.current;
    const intent = nextScreen.current;
    nextScreen.current = null;
    const existing = screenEntry();
    const index = previous ? previous.index + (intent?.replace ? 0 : 1) : 0;
    const entry = existing ?? {
      pathname: window.location.pathname,
      index,
      from: (intent?.replace ? previous?.from : previous?.pathname)?.replace(/\/$/, ""),
    };
    if (!existing) {
      scrollPositions.current.delete(index);
      window.history.replaceState({ ...window.history.state, carvisioScreen: entry }, "");
    }
    lastScreen.current = entry;

    if (!previous) return;
    const position = existing && scrollPositions.current.get(entry.index);
    const stopRestore = position && restoreScroll(position);
    const back = intent?.direction === "back" || entry.index < previous.index;
    // History swipes already animate in the browser. Replaying our slide
    // after the route commits makes the arriving page jump sideways again.
    const animate = intent !== null
      && window.matchMedia("(any-pointer: coarse) and (prefers-reduced-motion: no-preference)").matches;
    let motion: Animation | undefined;
    let waitingForScreen: MutationObserver | undefined;
    function animateScreen() {
      const screen = document.querySelector("main");
      if (!screen) return false;
      // Relative offsets let fixed controls keep their position in the viewport.
      motion = screen.animate?.([
        { position: "relative", insetInlineStart: back ? "-18px" : "18px", opacity: 0.72 },
        { position: "relative", insetInlineStart: "0px", opacity: 1 },
      ], { duration: 200, easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" });
      return true;
    }

    if (animate && !animateScreen()) {
      // A lazy screen can commit its loading state before rendering its main content.
      waitingForScreen = new MutationObserver(() => {
        if (animateScreen()) waitingForScreen?.disconnect();
      });
      waitingForScreen.observe(document.body, { childList: true, subtree: true });
    }
    return () => {
      waitingForScreen?.disconnect();
      motion?.cancel();
      stopRestore?.();
    };
  }, [pathname]);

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

export function ScreenLink({ children, direction, loadingIndicator = "navigation", onNavigate, ...props }: Omit<ComponentProps<typeof Link>, "legacyBehavior"> & {
  direction?: Direction;
  loadingIndicator?: "navigation" | "page";
}) {
  const { markNavigation, router } = useNavigation();
  return (
    <Link {...props} onNavigate={(event) => {
      let prevented = false;
      onNavigate?.({ preventDefault() { prevented = true; event.preventDefault(); } });
      if (prevented) return;
      if (direction === "back" && typeof props.href === "string") {
        event.preventDefault();
        router.backTo(props.href);
      } else {
        markNavigation(direction, props.replace);
      }
    }}>
      {children}
      {loadingIndicator === "navigation" && <PendingLink />}
    </Link>
  );
}
