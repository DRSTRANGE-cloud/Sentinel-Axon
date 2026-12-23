"use client";

import { useCallback, useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { fetchEntityTimeline, fetchForensicEvent } from "../api";
import type { ForensicEvent } from "../types";
import { DataTable } from "./DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { RefreshButton } from "@/components/ui/RefreshButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { describeEvent, ipDisplay, userLabel } from "@/features/logs/format";

export default function ForensicsView() {
  return <Suspense fallback={<Skeleton rows={7} />}><ForensicsContent /></Suspense>;
}

function formatActivity(event: ForensicEvent) {
  const like = {
    event_type: event.eventType,
    user_identifier: event.userIdentifier,
    ip_address: event.ipAddress,
    device_name: event.deviceName,
    location: event.location,
    risk_points: event.riskPoints,
    event_metadata: event.metadata,
  };
  return {
    user: userLabel(like),
    sentence: describeEvent(like).sentence,
  };
}

function ForensicsContent() {
  const search = useSearchParams();
  const initialUser = search.get("user") || "";
  const initialIp = search.get("ip") || "";
  const eventId = search.get("eventId") || "";
  const initialType = initialUser || !initialIp ? "user_identifier" : "ip_address";
  const initialValue = initialUser || initialIp;
  const [type, setType] = useState<"user_identifier" | "ip_address">(initialType);
  const [value, setValue] = useState(initialValue);
  const [events, setEvents] = useState<ForensicEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(Boolean(initialValue || eventId));
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [error, setError] = useState("");
  const reqIdRef = useRef(0);

  const loadEntity = useCallback(
    async (entityType: "user_identifier" | "ip_address", entity: string, initial = false) => {
      if (!entity.trim()) return;
      const ticket = ++reqIdRef.current;
      if (initial) setLoading(true);
      else setRefreshing(true);
      try {
        const result = await fetchEntityTimeline(entityType, entity.trim());
        if (ticket !== reqIdRef.current) return;
        setEvents(result.events);
        setTotal(result.total);
        setLastUpdated(new Date().toISOString());
        setError("");
      } catch (e) {
        if (ticket !== reqIdRef.current) return;
        setError(e instanceof Error ? e.message : "Unable to load activity timeline.");
      } finally {
        if (ticket === reqIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    let live = true;
    const showEvents = (result: { events: ForensicEvent[]; total: number }) => {
      if (live) {
        setEvents(result.events);
        setTotal(result.total);
        setLastUpdated(new Date().toISOString());
        setError("");
      }
    };
    const fail = (reason: unknown) => {
      if (live) setError(reason instanceof Error ? reason.message : "Unable to load activity timeline.");
    };
    if (initialValue) {
      fetchEntityTimeline(initialType, initialValue).then(showEvents).catch(fail).finally(() => { if (live) setLoading(false); });
    } else if (eventId) {
      fetchForensicEvent(eventId).then(async (event) => {
        if (!event || !live) return { events: [], total: 0 };
        const nextType = event.userIdentifier ? "user_identifier" : "ip_address";
        const nextValue = event.userIdentifier || event.ipAddress || "";
        setType(nextType);
        setValue(nextValue);
        if (!nextValue) return { events: [event], total: 1 };
        return fetchEntityTimeline(nextType, nextValue);
      }).then(showEvents).catch(fail).finally(() => { if (live) setLoading(false); });
    }
    return () => { live = false; };
  }, [initialType, initialValue, eventId]);

  const headingLabel = type === "user_identifier" && events[0]
    ? formatActivity(events[0]).user
    : value || "Event";

  return (
    <div className="space-y-4">
      <section className="pane p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Activity timeline</h2>
            <p className="mt-1 text-sm text-text-muted">Choose an entity from Logs or enter a user ID or IP address.</p>
          </div>
          {value.trim() ? (
            <RefreshButton
              onRefresh={() => loadEntity(type, value, false)}
              isRefreshing={refreshing || loading}
              lastUpdated={lastUpdated}
            />
          ) : null}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadEntity(type, value, true);
          }}
          className="mt-4 flex flex-wrap gap-2"
        >
          <select aria-label="Entity type" value={type} onChange={(e) => setType(e.target.value as typeof type)} className="border border-border bg-background px-3 py-2 text-sm">
            <option value="user_identifier">User</option>
            <option value="ip_address">IP address</option>
          </select>
          <input aria-label="Entity value" value={value} onChange={(e) => setValue(e.target.value)} className="min-w-48 flex-1 border border-border bg-background px-3 py-2 text-sm" placeholder="Enter exact user ID or IP" />
          <button className="bg-accent px-4 py-2 text-sm font-semibold text-background">Search</button>
        </form>
      </section>
      {loading ? (
        <Skeleton rows={7} />
      ) : error && !events.length ? (
        <ErrorState title="User Activity failed to load" message={error} onRetry={() => void loadEntity(type, value, true)} />
      ) : !events.length ? (
        <EmptyState title="No activity events" description="Select a user or IP to view its activity timeline." />
      ) : (
        <section className="pane overflow-x-auto">
          {error ? (
            <div className="p-3">
              <ErrorState title="Refresh failed; showing previous results" message={error} onRetry={() => void loadEntity(type, value, false)} />
            </div>
          ) : null}
          <h3 className="pane-header px-4 py-3 text-sm font-semibold">
            {type === "user_identifier" ? "User" : "IP"}: {headingLabel} · {events.length}{total > events.length ? ` of ${total}` : ""} events
          </h3>
          <DataTable>
            <thead>
              <tr>
                {["Time", "Activity", "Risk points", "User", "IP", "Device", "Location"].map((label) => (
                  <th key={label} className="px-3 py-2 text-left">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {events.map((event) => {
                const activity = formatActivity(event);
                const ip = ipDisplay(event.ipAddress);
                return (
                  <tr key={event.id} className="border-t border-border">
                    <td className="whitespace-nowrap px-3 py-2 font-mono">{event.timestamp}</td>
                    <td className="px-3 py-2">{activity.sentence}</td>
                    <td className="px-3 py-2 font-mono">{event.riskPoints}</td>
                    <td className="px-3 py-2">{activity.user}</td>
                    <td className={`px-3 py-2 font-mono ${ip.note ? "italic text-text-muted" : ""}`} title={ip.note ?? undefined}>
                      {event.ipAddress ? ip.text : "Not provided"}
                    </td>
                    <td className="px-3 py-2">{event.deviceName || "Not provided"}</td>
                    <td className="px-3 py-2">{event.location || "Not provided"}</td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        </section>
      )}
    </div>
  );
}
