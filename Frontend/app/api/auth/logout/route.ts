import { NextResponse } from "next/server";
import { dashboardAuthMode } from "@/lib/dashboard-auth";

export async function POST() {
  if (dashboardAuthMode() === "off") return NextResponse.json({ error: "Not found." }, { status: 404 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set("sentinel_analyst", "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
  response.cookies.set("sentinel_workspace", "", { path: "/", maxAge: 0 });
  response.cookies.set("sentinel_synthetic", "", { path: "/", maxAge: 0 });
  return response;
}
