import type { Catalog, Edits, OverridesPayload, RuleEdit } from "./types";

export const emptyEdits: Edits = { rules: {}, disabled: [], params: {} };

export function toPayload(edits: Edits): OverridesPayload | null {
  const payload: OverridesPayload = {};
  const rules = Object.fromEntries(Object.entries(edits.rules).filter(([, edit]) => Object.keys(edit).length > 0));
  if (Object.keys(rules).length) payload.rules = rules;
  if (edits.disabled.length) payload.disabled_rules = edits.disabled;
  Object.assign(payload, edits.params);
  return Object.keys(payload).length ? payload : null;
}

export function setRuleField(edits: Edits, catalog: Catalog, ruleId: string, field: keyof RuleEdit, value: number | null): Edits {
  const rule = catalog.rules.find((item) => item.rule_id === ruleId);
  if (!rule) return edits;
  const next: RuleEdit = { ...edits.rules[ruleId] };
  if (value === null || Number.isNaN(value) || value === rule[field]) delete next[field];
  else next[field] = value;
  return { ...edits, rules: { ...edits.rules, [ruleId]: next } };
}

export function setParam(edits: Edits, catalog: Catalog, name: string, value: number | null): Edits {
  const parameter = catalog.parameters.find((item) => item.name === name);
  const params = { ...edits.params };
  if (!parameter || value === null || Number.isNaN(value) || value === parameter.default) delete params[name];
  else params[name] = value;
  return { ...edits, params };
}

export function toggleDisabled(edits: Edits, ruleId: string): Edits {
  const disabled = edits.disabled.includes(ruleId) ? edits.disabled.filter((id) => id !== ruleId) : [...edits.disabled, ruleId];
  return { ...edits, disabled };
}

export function countChanges(edits: Edits): number {
  const ruleFields = Object.values(edits.rules).reduce((total, edit) => total + Object.keys(edit).length, 0);
  return ruleFields + edits.disabled.length + Object.keys(edits.params).length;
}
