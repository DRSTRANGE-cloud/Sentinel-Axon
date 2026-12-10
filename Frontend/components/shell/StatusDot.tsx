export function StatusDot({ status, label }: { status: "online" | "offline" | "checking"; label?: string }) {
  const color = status === "online" ? "bg-severity-low" : status === "offline" ? "bg-severity-critical" : "bg-text-muted";
  return <span className="inline-flex items-center gap-2 text-xs text-text-muted"><span className={`h-2 w-2 rounded-full ${color}`} aria-hidden="true" />{label ?? (status === "online" ? "API online" : status === "offline" ? "API offline" : "Checking API")}</span>;
}
