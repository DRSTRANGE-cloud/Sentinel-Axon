"use client";

import { useCallback, useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { fetchEntityTimeline, fetchForensicEvent } from "../api";
import type { ForensicEvent } from "../types";
import { DataTable } from "./DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";

export default function ForensicsView() {
  return <Suspense fallback={<Skeleton rows={7} />}><ForensicsContent /></Suspense>;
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
  const [error, setError] = useState("");

  const loadEntity = useCallback(async (entityType: "user_identifier" | "ip_address", entity: string) => {
    if (!entity.trim()) return;
    try {
      const result = await fetchEntityTimeline(entityType, entity.trim());
      setEvents(result.events);
      setTotal(result.total);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load entity timeline.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let live = true;
    const showEvents = (result: { events: ForensicEvent[]; total: number }) => {
      if (live) {
        setEvents(result.events);
        setTotal(result.total);
        setError("");
      }
    };
    const fail = (reason: unknown) => {
      if (live) setError(reason instanceof Error ? reason.message : "Unable to load entity timeline.");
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

  return (
    <div className="space-y-4">
      <section className="pane p-4">
        <h2 className="font-semibold">Entity timeline</h2>
        <p className="mt-1 text-sm text-text-muted">Choose an entity from Logs or enter a user or IP value.</p>
        <form onSubmit={(e) => { e.preventDefault(); setLoading(true); void loadEntity(type, value); }} className="mt-4 flex flex-wrap gap-2">
          <select aria-label="Entity type" value={type} onChange={(e) => setType(e.target.value as typeof type)} className="border border-border bg-background px-3 py-2 text-sm">
            <option value="user_identifier">User</option>
            <option value="ip_address">IP address</option>
          </select>
          <input aria-label="Entity value" value={value} onChange={(e) => setValue(e.target.value)} className="min-w-48 flex-1 border border-border bg-background px-3 py-2 text-sm" placeholder="Enter exact user or IP" />
          <button className="bg-accent px-4 py-2 text-sm font-semibold text-background">Search</button>
        </form>
      </section>
      {loading ? (
        <Skeleton rows={7} />
      ) : error ? (
        <ErrorState title="Forensics failed to load" message={error} onRetry={() => { setLoading(true); void loadEntity(type, value); }} />
      ) : !events.length ? (
        <EmptyState title="No entity events" description="Select a user or IP to view its events." />
      ) : (
        <section className="pane overflow-x-auto">
          <h3 className="pane-header px-4 py-3 text-sm font-semibold">
            {type === "user_identifier" ? "User" : "IP"}: {value || "Event"} · {events.length}{total > events.length ? ` of ${total}` : ""} events
          </h3>
          <DataTable>
            <thead>
              <tr>
                {["Time", "Event", "Risk points", "User", "IP", "User agent", "Device", "Location"].map((label) => (
                  <th key={label} className="px-3 py-2 text-left">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id} className="border-t border-border">
                  <td className="whitespace-nowrap px-3 py-2">{event.timestamp}</td>
                  <td className="px-3 py-2">{event.eventType}</td>
                  <td className="px-3 py-2">{event.riskPoints}</td>
                  {[event.userIdentifier, event.ipAddress, event.userAgent, event.deviceName, event.location].map((field, index) => (
                    <td key={`${event.id}-${index}`} className="max-w-64 break-all px-3 py-2">
                      {field === null || field === undefined ? "Not provided" : field === "" ? "None" : field}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </DataTable>
        </section>
      )}
    </div>
  );
}
