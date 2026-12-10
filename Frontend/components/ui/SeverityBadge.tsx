const colors: Record<string, string> = {
  UNKNOWN: "text-text-muted border-border",
  DEBUG: "text-text-muted border-border",
  INFO: "text-accent border-accent/50",
  WARN: "text-severity-medium border-severity-medium/50",
  ERROR: "text-severity-high border-severity-high/50",
  LOW: "text-severity-low border-severity-low/50",
  MEDIUM: "text-severity-medium border-severity-medium/50",
  HIGH: "text-severity-high border-severity-high/50",
  CRITICAL: "text-severity-critical border-severity-critical/50",
};

export function SeverityBadge({ severity }: { severity: string }) {
  const label = severity.toUpperCase();
  const color = colors[label] ?? colors.UNKNOWN;
  return <span className={`inline-flex border px-2 py-0.5 text-xs font-semibold ${color}`}>{label}</span>;
}
