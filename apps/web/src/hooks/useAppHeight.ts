"use client";

import { useEffect } from "react";

/**
 * Pins the game screen to the *visible* viewport on phones.
 *
 * - `--app-height`: visible height. Shrinks when the on-screen keyboard opens (including iOS
 *   Safari, which ignores `interactive-widget`), so the board and chat input both stay on screen.
 * - `--app-top`: how far the visible area is panned down. iOS pans the visual viewport to
 *   reveal a focused input even when the page can't scroll; following that pan keeps the whole
 *   layout in view instead of leaving only the input at the top.
 *
 * The document itself is locked so there's nothing for the browser to scroll.
 */
export function useAppHeight(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = document.documentElement;
    root.classList.add("app-locked");
    if (!viewport) return () => root.classList.remove("app-locked");

    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (window.scrollY !== 0) window.scrollTo(0, 0);
        root.style.setProperty("--app-height", `${viewport.height}px`);
        root.style.setProperty("--app-top", `${viewport.offsetTop}px`);
      });
    };

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      root.classList.remove("app-locked");
      root.style.removeProperty("--app-height");
      root.style.removeProperty("--app-top");
    };
  }, []);
}
