"use client";

import { useEffect, useState } from "react";
import { fetchForensicEvent } from "./api";
import type { ForensicEvent } from "./types";

export function useForensicEvent(eventId?: string) {
  const [event, setEvent] = useState<ForensicEvent | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadedEventId, setLoadedEventId] = useState<string | undefined>();
  useEffect(() => {
    let cancelled = false;
    fetchForensicEvent(eventId).then((value) => { if (!cancelled) { setEvent(value); setError(null); } })
      .catch((reason: unknown) => { if (!cancelled) { setEvent(null); setError(reason instanceof Error ? reason.message : "Unable to load events."); } })
      .finally(() => { if (!cancelled) { setIsLoading(false); setLoadedEventId(eventId); } });
    return () => { cancelled = true; };
  }, [eventId]);
  return { event, isLoading: isLoading || loadedEventId !== eventId, error };
}
