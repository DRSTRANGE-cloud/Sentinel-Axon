import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { dashboardAuthMode } from "@/lib/dashboard-auth";

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export async function GET() {
  const jar = await cookies();
  return NextResponse.json({ id: jar.get("sentinel_workspace")?.value ?? "", isSynthetic: jar.get("sentinel_synthetic")?.value === "1" });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.id !== "string" || !UUID_RE.test(body.id) || typeof body.isSynthetic !== "boolean") {
    return NextResponse.json({ error: "Invalid workspace selection." }, { status: 400 });
  }
  const jar = await cookies();
  const token = dashboardAuthMode() === "off" ? process.env.ANALYST_API_TOKEN?.trim() : jar.get("sentinel_analyst")?.value;
  const backend = process.env.BACKEND_URL?.replace(/\/+$/, "");
  let isSynthetic = body.isSynthetic;
  if (token && backend) {
    try {
      const check = await fetch(`${backend}/v1/workspaces?workspace_id=${encodeURIComponent(body.id)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!check.ok) {
        return NextResponse.json({ error: "Workspace authorization check failed." }, { status: check.status === 401 ? 401 : 403 });
      }
      const rows = (await check.json().catch(() => [])) as Array<{ id?: string; is_synthetic?: boolean }>;
      const match = Array.isArray(rows) ? rows.find((w) => w.id === body.id) : undefined;
      if (!match) {
        return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
      }
      isSynthetic = Boolean(match.is_synthetic);
    } catch {
      return NextResponse.json({ error: "Could not verify workspace with backend." }, { status: 502 });
    }
  }
  const response = NextResponse.json({ ok: true, id: body.id, isSynthetic });
  response.cookies.set("sentinel_workspace", body.id, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  response.cookies.set("sentinel_synthetic", isSynthetic ? "1" : "0", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return response;
}
