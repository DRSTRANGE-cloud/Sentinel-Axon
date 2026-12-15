export function dashboardAuthMode(): "on" | "off" {
  const mode = process.env.DASHBOARD_AUTH?.toLowerCase();
  const resolved = mode === "off" ? "off" : "on";
  return resolved;
}

const serverState = globalThis as typeof globalThis & { __sentinelOpenAccessWarning?: boolean };
if (process.env.DASHBOARD_AUTH?.toLowerCase() === "off" && process.env.NODE_ENV === "production" && !serverState.__sentinelOpenAccessWarning) {
  serverState.__sentinelOpenAccessWarning = true;
  console.warn("DASHBOARD_AUTH=off: analyst dashboard is publicly accessible.");
}

export function hasDashboardToken(): boolean {
  return Boolean(process.env.ANALYST_API_TOKEN);
}
