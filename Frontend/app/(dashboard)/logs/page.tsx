import type { Metadata } from "next";
import LogsView from "@/features/logs/components/LogsView";

export const metadata: Metadata = { title: "Logs", description: "Inspect security and application events from the Sentinel API." };
export default function LogsPage() { return <LogsView />; }
