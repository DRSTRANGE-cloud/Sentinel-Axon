"use client";

import { useEffect, useState } from "react";

export function useSlowLoadNotice(isInitialLoading: boolean, delayMs = 4000): boolean {
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    if (!isInitialLoading) {
      const clearTimer = window.setTimeout(() => setIsSlow(false), 0);
      return () => window.clearTimeout(clearTimer);
    }
    const timer = window.setTimeout(() => setIsSlow(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [isInitialLoading, delayMs]);

  return isInitialLoading && isSlow;
}
