"use client";

import type { Catalog, Edits, RuleEdit, RuleInfo } from "../types";
import { setParam, setRuleField, toggleDisabled } from "../overrides";

const input = "w-16 border border-border bg-background px-2 py-1 text-right font-mono text-sm focus:border-accent focus:outline-none";
const changed = "border-accent text-accent";

function parse(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

function Cell({ rule, field, edits, catalog, label, onChange }: {
  rule: RuleInfo;
  field: keyof RuleEdit;
  edits: Edits;
  catalog: Catalog;
  label: string;
  onChange: (next: Edits) => void;
}) {
  const base = rule[field];
  if (base === null) return <span className="text-text-muted">-</span>;
  const current = edits.rules[rule.rule_id]?.[field] ?? base;
  return (
    <input
      type="number"
      aria-label={`${rule.rule_id} ${label}`}
      className={`${input} ${current !== base ? changed : ""}`}
      value={current}
      min={0}
      onChange={(event) => onChange(setRuleField(edits, catalog, rule.rule_id, field, parse(event.target.value)))}
    />
  );
}

function RuleTable({ title, rules, edits, catalog, onChange }: { title: string; rules: RuleInfo[]; edits: Edits; catalog: Catalog; onChange: (next: Edits) => void }) {
  const windowed = rules[0]?.kind === "windowed";
  return (
    <div>
      <h3 className="px-3 pb-1 pt-3 text-xs font-semibold uppercase text-text-muted">{title}</h3>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-text-muted">
            <th className="px-3 py-1 font-normal">Rule</th>
            <th className="px-1 py-1 text-right font-normal">Points</th>
            {windowed ? <th className="px-1 py-1 text-right font-normal">Min</th> : null}
            {windowed ? <th className="px-1 py-1 text-right font-normal">Count</th> : null}
            <th className="px-3 py-1 text-right font-normal">Off</th>
          </tr>
        </thead>
        <tbody>
          {rules.map((rule) => {
            const off = edits.disabled.includes(rule.rule_id);
            return (
              <tr key={rule.rule_id} className={`border-t border-border ${off ? "opacity-50" : ""}`}>
                <td className="px-3 py-1.5" title={rule.description}>
                  <span className="font-mono text-accent">{rule.rule_id}</span> <span>{rule.name}</span>
                </td>
                <td className="px-1 py-1 text-right"><Cell rule={rule} field="points" label="points" edits={edits} catalog={catalog} onChange={onChange} /></td>
                {windowed ? <td className="px-1 py-1 text-right"><Cell rule={rule} field="window_minutes" label="window in minutes" edits={edits} catalog={catalog} onChange={onChange} /></td> : null}
                {windowed ? <td className="px-1 py-1 text-right"><Cell rule={rule} field="threshold" label="event count threshold" edits={edits} catalog={catalog} onChange={onChange} /></td> : null}
                <td className="px-3 py-1 text-right">
                  <input type="checkbox" aria-label={`Switch ${rule.rule_id} off`} checked={off} onChange={() => onChange(toggleDisabled(edits, rule.rule_id))} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function RulePanel({ catalog, edits, changes, onChange, onReset }: {
  catalog: Catalog;
  edits: Edits;
  changes: number;
  onChange: (next: Edits) => void;
  onReset: () => void;
}) {
  return (
    <aside className="pane" aria-label="Rule settings">
      <div className="pane-header flex items-center justify-between px-3 py-2">
        <h2 className="text-sm font-semibold">Rule settings</h2>
        <button type="button" onClick={onReset} disabled={changes === 0} className="border border-border px-2 py-1 text-xs text-accent enabled:hover:border-accent disabled:text-text-muted">
          Reset{changes ? ` (${changes})` : ""}
        </button>
      </div>
      <RuleTable title="Single-event rules" rules={catalog.rules.filter((rule) => rule.kind === "single")} edits={edits} catalog={catalog} onChange={onChange} />
      <RuleTable title="Windowed rules" rules={catalog.rules.filter((rule) => rule.kind === "windowed")} edits={edits} catalog={catalog} onChange={onChange} />
      <h3 className="px-3 pb-1 pt-4 text-xs font-semibold uppercase text-text-muted">Thresholds and extras</h3>
      <ul className="pb-2">
        {catalog.parameters.map((parameter) => {
          const current = edits.params[parameter.name] ?? parameter.default;
          return (
            <li key={parameter.name} className="flex items-center justify-between gap-2 border-t border-border px-3 py-1.5 text-sm">
              <label htmlFor={`param-${parameter.name}`}>{parameter.label}</label>
              <input
                id={`param-${parameter.name}`}
                type="number"
                className={`${input} w-24 ${current !== parameter.default ? changed : ""}`}
                value={current}
                min={parameter.min}
                max={parameter.max}
                step={parameter.step}
                onChange={(event) => onChange(setParam(edits, catalog, parameter.name, parse(event.target.value)))}
              />
            </li>
          );
        })}
      </ul>
      <p className="border-t border-border px-3 py-2 text-xs text-text-muted">Hover a rule for its description. Accent-colored values differ from what is deployed.</p>
    </aside>
  );
}
