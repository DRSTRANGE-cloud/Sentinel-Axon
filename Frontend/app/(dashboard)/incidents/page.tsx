import type { Metadata } from "next";
import IncidentList from "@/features/incidents/components/IncidentList";
export const metadata: Metadata = { title: "Incidents", description: "Filter and review Sentinel incidents." };
export default function IncidentsPage() { return <IncidentList />; }
