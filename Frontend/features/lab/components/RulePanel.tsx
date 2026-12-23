"use client";

import { ChevronDown } from "lucide-react";
import type { Catalog, Edits, RuleEdit, RuleInfo } from "../types";
import { setParam, setRuleField, toggleDisabled } from "../overrides";

const input =
  "w-full min-w-0 border border-border bg-background px-1.5 py-1 text-right font-mono text-xs text-foreground focus:border-accent focus:outline-none";
const changed = "border-severity-medium bg-severity-medium/10 text-severity-medium";

function parse(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

function Cell({
  rule,
  field,
  edits,
  catalog,
  label,
  onChange,
}: {
  rule: RuleInfo;
  field: keyof RuleEdit;
  edits: Edits;
  catalog: Catalog;
  label: string;
  onChange: (next: Edits) => void;
}) {
  const base = rule[field];
  if (base === null) return <span className="text-text-muted">—</span>;
  const current = edits.rules[rule.rule_id]?.[field] ?? base;
  const modified = current !== base;
  return (
    <input
      type="number"
      aria-label={`${rule.rule_id} ${label}`}
      title={modified ? `Deployed default: ${base}` : `Default: ${base}`}
      className={`${input} ${modified ? changed : ""}`}
      value={current}
      min={0}
      onChange={(event) => onChange(setRuleField(edits, catalog, rule.rule_id, field, parse(event.target.value)))}
    />
  );
}

function RuleTable({
  title,
  rules,
  edits,
  catalog,
  onChange,
}: {
  title: string;
  rules: RuleInfo[];
  edits: Edits;
  catalog: Catalog;
  onChange: (next: Edits) => void;
}) {
  const windowed = rules[0]?.kind === "windowed";
  return (
    <div>
      <h3 className="px-3 pb-1 pt-3 text-[10px] font-bold uppercase tracking-wider text-text-muted">{title}</h3>
      <table className="w-full table-fixed text-xs">
        <colgroup>
          {windowed ? (
            <>
              <col className="w-[40%]" />
              <col className="w-[16%]" />
              <col className="w-[16%]" />
              <col className="w-[16%]" />
              <col className="w-[12%]" />
            </>
          ) : (
            <>
              <col className="w-[62%]" />
              <col className="w-[24%]" />
              <col className="w-[14%]" />
            </>
          )}
        </colgroup>
        <thead>
          <tr className="text-left text-[10px] text-text-muted">
            <th className="px-3 py-1 font-normal">Rule</th>
            <th className="px-1 py-1 text-right font-normal">Pts</th>
            {windowed ? <th className="px-1 py-1 text-right font-normal">Min</th> : null}
            {windowed ? <th className="px-1 py-1 text-right font-normal">Hits</th> : null}
            <th className="px-3 py-1 text-right font-normal">Off</th>
          </tr>
        </thead>
        <tbody>
          {rules.map((rule) => {
            const off = edits.disabled.includes(rule.rule_id);
            const hasRuleEdit = off || Object.keys(edits.rules[rule.rule_id] ?? {}).length > 0;
            return (
              <tr
                key={rule.rule_id}
                className={`border-t border-border/80 ${off ? "bg-surface-raised/30 opacity-55" : hasRuleEdit ? "bg-severity-medium/5" : ""}`}
              >
                <td className="break-words px-3 py-1.5 align-middle leading-snug" title={rule.description}>
                  <span className="font-mono font-semibold text-accent">{rule.rule_id}</span>{" "}
                  <span className="text-foreground">{rule.name}</span>
                </td>
                <td className="px-1 py-1 text-right align-middle">
                  <Cell rule={rule} field="points" label="points" edits={edits} catalog={catalog} onChange={onChange} />
                </td>
                {windowed ? (
                  <td className="px-1 py-1 text-right align-middle">
                    <Cell
                      rule={rule}
                      field="window_minutes"
                      label="window in minutes"
                      edits={edits}
                      catalog={catalog}
                      onChange={onChange}
                    />
                  </td>
                ) : null}
                {windowed ? (
                  <td className="px-1 py-1 text-right align-middle">
                    <Cell
                      rule={rule}
                      field="threshold"
                      label="event count threshold"
                      edits={edits}
                      catalog={catalog}
                      onChange={onChange}
                    />
                  </td>
                ) : null}
                <td className="px-3 py-1 text-right align-middle">
                  <input
                    type="checkbox"
                    aria-label={`Switch ${rule.rule_id} off`}
                    checked={off}
                    className="accent-accent"
                    onChange={() => onChange(toggleDisabled(edits, rule.rule_id))}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function RulePanel({
  catalog,
  edits,
  changes,
  onChange,
  onReset,
}: {
  catalog: Catalog;
  edits: Edits;
  changes: number;
  onChange: (next: Edits) => void;
  onReset: () => void;
}) {
  const paramEdits = Object.keys(edits.params).length;

  return (
    <aside className="pane overflow-hidden" aria-label="Rule configuration" data-tour="lab-rules">
      <div className="pane-header flex items-center justify-between gap-2 px-3 py-2.5">
        <div>
          <h2 className="text-sm font-semibold">Rule configuration</h2>
          <p className="text-[11px] text-text-muted">Amber values are experimental</p>
        </div>
        <button
          type="button"
          onClick={onReset}
          disabled={changes === 0}
          className="min-h-[40px] border border-border bg-background px-2 py-1 text-[11px] font-medium text-accent enabled:hover:border-accent disabled:cursor-not-allowed disabled:text-text-muted sm:min-h-0"
        >
          Reset{changes ? ` (${changes})` : ""}
        </button>
      </div>

      <RuleTable
        title="Single-event rules"
        rules={catalog.rules.filter((rule) => rule.kind === "single")}
        edits={edits}
        catalog={catalog}
        onChange={onChange}
      />
      <RuleTable
        title="Windowed rules"
        rules={catalog.rules.filter((rule) => rule.kind === "windowed")}
        edits={edits}
        catalog={catalog}
        onChange={onChange}
      />

      {catalog.parameters.length > 0 ? (
        <details className="group border-t border-border">
          <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-xs font-semibold text-foreground hover:bg-surface-raised">
            <span>
              Advanced thresholds &amp; extras
              {paramEdits > 0 ? (
                <span className="ml-2 font-mono text-[10px] text-severity-medium">{paramEdits} modified</span>
              ) : null}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-text-muted transition-transform group-open:rotate-180" />
          </summary>
          <ul className="border-t border-border/70 pb-1">
            {catalog.parameters.map((parameter) => {
              const current = edits.params[parameter.name] ?? parameter.default;
              const modified = current !== parameter.default;
              return (
                <li key={parameter.name} className="flex items-center justify-between gap-3 border-t border-border/60 px-3 py-1.5 text-xs first:border-t-0">
                  <label htmlFor={`param-${parameter.name}`} className="min-w-0 break-words text-foreground">
                    {parameter.label}
                  </label>
                  <div className="w-20 shrink-0">
                    <input
                      id={`param-${parameter.name}`}
                      type="number"
                      title={modified ? `Deployed default: ${parameter.default}` : `Default: ${parameter.default}`}
                      className={`${input} ${modified ? changed : ""}`}
                      value={current}
                      min={parameter.min}
                      max={parameter.max}
                      step={parameter.step}
                      onChange={(event) => onChange(setParam(edits, catalog, parameter.name, parse(event.target.value)))}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </aside>
  );
}
