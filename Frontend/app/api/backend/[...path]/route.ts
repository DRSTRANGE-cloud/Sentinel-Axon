import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { dashboardAuthMode } from "@/lib/dashboard-auth";

const GET_EXACT = new Set(["v1/events", "v1/incidents", "v1/workspaces", "v1/applications", "v1/auth/check"]);
const UUID = "[0-9a-fA-F-]{36}";

function allowed(method: string, path: string) {
  if (method === "GET") return GET_EXACT.has(path) || /^v1\/(incidents|applications)\/[0-9a-fA-F-]{36}$/.test(path) || /^v1\/incidents\/[0-9a-fA-F-]{36}\/investigation$/.test(path) || /^v1\/stats\/[a-zA-Z0-9/_-]+$/.test(path);
  if (method === "POST") return new RegExp(`^v1/incidents/${UUID}/(investigate|report)$`).test(path);
  if (method === "PATCH") return new RegExp(`^v1/incidents/${UUID}$`).test(path);
  return false;
}

async function forward(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await context.params;
  const path = segments.join("/");
  const method = request.method.toUpperCase();
  if (!allowed(method, path)) { console.warn(`${method} /${path} 403`); return NextResponse.json({ error: "request_failed" }, { status: 403 }); }
  const jar = await cookies();
  const token = dashboardAuthMode() === "off" ? process.env.ANALYST_API_TOKEN : jar.get("sentinel_analyst")?.value;
  const backend = process.env.BACKEND_URL?.replace(/\/+$/, "");
  if (!token) { console.warn(`${method} /${path} 503`); return NextResponse.json({ error: "not_configured" }, { status: 503 }); }
  if (!backend) { console.warn(`${method} /${path} 503`); return NextResponse.json({ error: "not_configured" }, { status: 503 }); }
  const target = new URL(`${backend}/${path}`);
  request.nextUrl.searchParams.forEach((value, key) => target.searchParams.append(key, value));
  if (!["v1/workspaces", "v1/auth/check"].includes(path) && !target.searchParams.has("workspace_id")) {
    const workspace = jar.get("sentinel_workspace")?.value;
    if (workspace) target.searchParams.set("workspace_id", workspace);
  }
  const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: request.headers.get("accept") || "application/json" });
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("Content-Type", contentType);
  let upstream: Response;
  try {
    upstream = await fetch(target, { method, headers, body: method === "GET" ? undefined : await request.arrayBuffer(), cache: "no-store", signal: AbortSignal.timeout(15000) });
  } catch {
    console.warn(`${method} /${path} 502`);
    return NextResponse.json({ detail: "Sentinel backend request failed." }, { status: 502 });
  }
  console.info(`${method} /${path} ${upstream.status}`);
  if (!upstream.ok) {
    const code = upstream.status === 401 ? "access_key_rejected" : upstream.status >= 500 ? "backend_error" : "request_failed";
    return NextResponse.json({ error: code }, { status: upstream.status });
  }
  const responseHeaders = new Headers();
  for (const name of ["content-type", "content-disposition"]) { const value = upstream.headers.get(name); if (value) responseHeaders.set(name, value); }
  return new NextResponse(upstream.body, { status: upstream.status, headers: responseHeaders });
}

export const GET = forward;
export const POST = forward;
export const PATCH = forward;
