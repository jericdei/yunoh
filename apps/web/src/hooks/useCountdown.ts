"use client";

import type { PhaseTimer } from "@yunoh/shared";
import { useEffect, useState } from "react";

/** Seconds left on a server timer, ticking locally once per displayed second. Progress is in [0, 1]. */
export function useCountdown(timer: PhaseTimer | null) {
  const [remainingMs, setRemainingMs] = useState(timer?.remainingMs ?? 0);

  useEffect(() => {
    if (!timer) return setRemainingMs(0);
    const endsAt = Date.now() + timer.remainingMs;
    let handle: ReturnType<typeof setTimeout>;
    const tick = () => {
      const left = Math.max(0, endsAt - Date.now());
      setRemainingMs(left);
      if (left > 0) handle = setTimeout(tick, (left % 1000 || 1000) + 20);
    };
    tick();
    return () => clearTimeout(handle);
  }, [timer]);

  return {
    seconds: Math.ceil(remainingMs / 1000),
    progress: timer ? remainingMs / timer.totalMs : 0,
  };
}
