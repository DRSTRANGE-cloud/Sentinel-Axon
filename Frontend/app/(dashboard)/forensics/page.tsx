import type { Metadata } from "next";
import ForensicsView from "@/features/forensics/components/ForensicsView";

export const metadata: Metadata = { title: "Forensics", description: "Review event details returned by the Sentinel events API." };
export default function ForensicsPage() { return <ForensicsView />; }
