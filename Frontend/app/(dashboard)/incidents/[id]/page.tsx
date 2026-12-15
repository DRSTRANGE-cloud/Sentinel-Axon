import type { Metadata } from "next";
import IncidentDetail from "@/features/incidents/components/IncidentDetail";
export const metadata: Metadata = { title: "Incident detail", description: "Inspect incident evidence and validated investigation results." };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <IncidentDetail id={id} />; }
