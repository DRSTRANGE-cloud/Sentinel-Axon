import { NextResponse } from "next/server";
import { cookies } from "next/headers";

export async function GET() {
  const jar = await cookies();
  return NextResponse.json({ id: jar.get("sentinel_workspace")?.value ?? "", isSynthetic: jar.get("sentinel_synthetic")?.value === "1" });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.id !== "string" || typeof body.isSynthetic !== "boolean") return NextResponse.json({ error: "Invalid workspace selection." }, { status: 400 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set("sentinel_workspace", body.id, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  response.cookies.set("sentinel_synthetic", body.isSynthetic ? "1" : "0", { secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return response;
}
