import type { Metadata } from "next";

export const metadata: Metadata = { title: "Dashboard configuration required", description: "Configure the analyst token for the dashboard server." };

export default function ConfigurationErrorPage() {
  return <main className="grid min-h-screen place-items-center p-6"><section className="pane max-w-xl space-y-3 p-6"><h1 className="text-xl font-semibold">Dashboard configuration required</h1><p className="text-sm text-text-muted">DASHBOARD_AUTH=off requires ANALYST_API_TOKEN to be configured in the frontend server environment.</p></section></main>;
}
