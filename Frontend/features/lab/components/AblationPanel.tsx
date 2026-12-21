"use client";

import { useState } from "react";
import { ErrorState } from "@/components/ui/ErrorState";
import { getAblation } from "../api";
import type { AblationRow } from "../types";

const tone: Record<string, string> = {
  critical: "text-severity-critical",
  "tunes severity": "text-severity-medium",
  "no effect in this library": "text-text-muted",
};

export function AblationPanel() {
  const [rows, setRows] = useState<AblationRow[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function run() {
    setLoading(true);
    setError("");
    getAblation()
      .then((response) => {
        setRows(response.rows);
        setError("");
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Ablation failed."))
      .finally(() => setLoading(false));
  }

  return (
    <section className="overflow-hidden" aria-label="Rule ablation">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <p className="text-[11px] text-text-muted">
          Switch each shipped rule off one at a time against the global scenario library. Read-only.
        </p>
        <button
          type="button"
          onClick={run}
          disabled={loading}
          className="border border-border bg-background px-3 py-1.5 text-xs font-semibold text-accent enabled:hover:border-accent disabled:cursor-not-allowed disabled:text-text-muted"
        >
          {loading ? "Running…" : rows ? "Run again" : "Run ablation"}
        </button>
      </div>
      {error ? (
        <div className="p-3">
          <ErrorState title="Ablation failed" message={error} onRetry={run} />
        </div>
      ) : null}
      {rows ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-border bg-surface-raised/40 text-text-muted">
              <tr>
                {["Rule", "Role", "Attacks it alone catches", "Severity it lowers", "False alarms it causes"].map((name) => (
                  <th key={name} className="px-3 py-2 font-medium">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.rule_id} className="border-t border-border align-top">
                  <td className="px-3 py-2 font-mono font-semibold text-accent">{row.rule_id}</td>
                  <td className={`px-3 py-2 font-semibold ${tone[row.role] ?? ""}`}>{row.role}</td>
                  <td className="px-3 py-2">{row.malicious_missed.join(", ") || "—"}</td>
                  <td className="px-3 py-2">{row.severity_lowered.join(", ") || "—"}</td>
                  <td className="px-3 py-2">{row.false_positives_removed.join(", ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-border bg-surface-raised/40 px-3 py-2 text-[11px] text-text-muted">
            &quot;No effect in this library&quot; means the authored scenarios do not exercise that rule on its own, not that the rule is unused.
          </p>
        </div>
      ) : null}
    </section>
  );
}
