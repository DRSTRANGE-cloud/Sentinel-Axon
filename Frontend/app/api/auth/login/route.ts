import { NextResponse } from "next/server";
import { dashboardAuthMode } from "@/lib/dashboard-auth";

export async function POST(request: Request) {
  if (dashboardAuthMode() === "off") return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { accessKey } = await request.json().catch(() => ({}));
  if (typeof accessKey !== "string" || !accessKey.trim()) return NextResponse.json({ error: "Enter the analyst access key." }, { status: 400 });
  const key = accessKey.trim();
  const backend = process.env.BACKEND_URL?.replace(/\/+$/, "");
  if (!backend) return NextResponse.json({ error: "Backend is not configured." }, { status: 503 });
  let checked: Response;
  try {
    checked = await fetch(`${backend}/v1/auth/check`, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout(8000) });
  } catch {
    return NextResponse.json({ error: "Could not reach the Sentinel backend." }, { status: 502 });
  }
  if (!checked.ok) return NextResponse.json({ error: "That access key was not accepted." }, { status: 401 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set("sentinel_analyst", key, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return response;
}
