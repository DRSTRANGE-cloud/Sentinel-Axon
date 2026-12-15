import type { Metadata } from "next";
import OverviewClient from "@/features/overview/OverviewClient";
export const metadata: Metadata = { title: "Overview", description: "Sentinel event and incident overview." };
export default function OverviewPage() { return <OverviewClient />; }
