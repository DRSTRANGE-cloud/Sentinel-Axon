import type { Metadata } from "next";
import IncidentsView from "@/features/incidents/components/IncidentsView";

export const metadata: Metadata = { title: "Incidents", description: "Review incident summaries and reports from the Sentinel API." };
export default function IncidentsPage() { return <IncidentsView />; }
