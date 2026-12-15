import type { Metadata } from "next";
import LoginClient from "@/features/auth/LoginClient";
import { dashboardAuthMode } from "@/lib/dashboard-auth";
import { notFound } from "next/navigation";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Analyst login", description: "Sign in to the Sentinel Axon analyst dashboard." };
export default function LoginPage() { if (dashboardAuthMode() === "off") notFound(); return <LoginClient />; }
