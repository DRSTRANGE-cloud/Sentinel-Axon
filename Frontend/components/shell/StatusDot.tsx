export function StatusDot({ status, label }: { status: "online" | "waking" | "offline" | "checking"; label?: string }) {
  const color =
    status === "online"
      ? "bg-severity-low"
      : status === "waking"
        ? "bg-severity-medium animate-pulse motion-reduce:animate-none"
        : status === "offline"
          ? "bg-severity-critical"
          : "bg-text-muted";
  const defaultLabel =
    status === "online"
      ? "API online"
      : status === "waking"
        ? "Backend waking…"
        : status === "offline"
          ? "API offline"
          : "Checking API";
  return (
    <span className="inline-flex items-center gap-2 text-xs text-text-muted">
      <span className={`h-2 w-2 rounded-full ${color}`} aria-hidden="true" />
      {label ?? defaultLabel}
    </span>
  );
}
