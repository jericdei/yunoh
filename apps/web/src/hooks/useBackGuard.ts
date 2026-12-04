"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Touches starting this close to a screen edge are where iOS starts its back/forward swipe. */
const EDGE_PX = 24;
const INTERACTIVE = "button, a, input, textarea, select, label, [role='button']";

/**
 * Keeps phones' "swipe from the edge to go back" from throwing a player out of the room,
 * e.g. when a stroke starts near the edge of the board. Two layers:
 *
 * 1. iOS Safari: cancelling a touch that starts at the very edge stops the swipe from
 *    beginning. Taps on buttons/links are left alone, since cancelling the touch would also
 *    cancel their click.
 * 2. Everything else (Android's system back gesture, which no web page can block, the back
 *    button, or a swipe that got through): an extra history entry for the room absorbs the
 *    "back". Going back then lands on the same room, re-arms the guard and asks whether to
 *    leave. The entry is pushed without a URL, so Next.js copies its state onto it and
 *    treats the traversal as a no-op.
 */
export function useBackGuard(onLeave: () => void): void {
  const router = useRouter();
  const onLeaveRef = useRef(onLeave);
  onLeaveRef.current = onLeave;

  useEffect(() => {
    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch || event.touches.length > 1) return;
      const atEdge = touch.clientX < EDGE_PX || touch.clientX > window.innerWidth - EDGE_PX;
      if (!atEdge) return;
      if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return;
      event.preventDefault();
    };
    document.addEventListener("touchstart", onTouchStart, { passive: false });

    const isGuard = () => (window.history.state as { yunohGuard?: boolean } | null)?.yunohGuard === true;
    const arm = () => {
      if (!isGuard()) window.history.pushState({ yunohGuard: true }, "");
    };
    const onPopState = () => {
      if (isGuard()) return; // Moved forward onto the guard again; nothing to do.
      if (window.confirm("Leave the room?")) {
        onLeaveRef.current();
        router.push("/");
      } else {
        arm();
      }
    };
    arm();
    window.addEventListener("popstate", onPopState);

    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("popstate", onPopState);
    };
  }, [router]);
}
