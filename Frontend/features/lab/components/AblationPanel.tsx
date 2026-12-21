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
    getAblation()
      .then((response) => {
        setRows(response.rows);
        setError("");
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setLoading(false));
  }

  return (
    <section className="pane" aria-label="Rule ablation">
      <div className="pane-header flex items-center justify-between px-3 py-2">
        <div>
          <h2 className="text-sm font-semibold">Which rules matter?</h2>
          <p className="text-xs text-text-muted">Switch each rule off, one at a time, and see what stops being detected.</p>
        </div>
        <button type="button" onClick={run} disabled={loading} className="border border-border px-3 py-1.5 text-sm text-accent enabled:hover:border-accent disabled:text-text-muted">
          {loading ? "Running..." : rows ? "Run again" : "Run ablation"}
        </button>
      </div>
      {error ? <div className="p-3"><ErrorState title="Ablation failed" message={error} onRetry={run} /></div> : null}
      {rows ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="text-xs text-text-muted">
                {["Rule", "Role", "Attacks it alone catches", "Severity it lowers", "False alarms it causes"].map((name) => <th key={name} className="px-3 py-2 font-normal">{name}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.rule_id} className="border-t border-border align-top">
                  <td className="px-3 py-1.5 font-mono text-accent">{row.rule_id}</td>
                  <td className={`px-3 py-1.5 ${tone[row.role] ?? ""}`}>{row.role}</td>
                  <td className="px-3 py-1.5">{row.malicious_missed.join(", ") || "-"}</td>
                  <td className="px-3 py-1.5">{row.severity_lowered.join(", ") || "-"}</td>
                  <td className="px-3 py-1.5">{row.false_positives_removed.join(", ") || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-border px-3 py-2 text-xs text-text-muted">&quot;No effect in this library&quot; means the scenarios here do not exercise that rule on its own. It does not mean the rule is useless.</p>
        </div>
      ) : null}
    </section>
  );
}
