import type { Metadata } from "next";
import ApplicationsClient from "@/features/applications/ApplicationsClient";
export const metadata: Metadata = { title: "Applications", description: "Read-only application integration status." };
export default function ApplicationsPage() { return <ApplicationsClient />; }
