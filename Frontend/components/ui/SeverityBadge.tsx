const colors: Record<string, string> = {
  UNKNOWN: "text-text-muted border-border bg-background/40",
  DEBUG: "text-text-muted border-border bg-background/40",
  INFO: "text-accent border-accent/50 bg-accent/10",
  WARN: "text-severity-medium border-severity-medium/50 bg-severity-medium/10",
  ERROR: "text-severity-high border-severity-high/50 bg-severity-high/10",
  LOW: "text-severity-low border-severity-low/50 bg-severity-low/10",
  MEDIUM: "text-severity-medium border-severity-medium/50 bg-severity-medium/10",
  HIGH: "text-severity-high border-severity-high/50 bg-severity-high/10",
  CRITICAL: "text-severity-critical border-severity-critical/50 bg-severity-critical/10",
};

export function SeverityBadge({ severity }: { severity: string }) {
  const label = severity.toUpperCase();
  const color = colors[label] ?? colors.UNKNOWN;
  return (
    <span
      className={`inline-flex h-5 w-[4.75rem] shrink-0 items-center justify-center rounded-sm border px-1.5 font-sans text-[10px] font-semibold leading-none tracking-wider whitespace-nowrap ${color}`}
    >
      {label}
    </span>
  );
}
