import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { dashboardAuthMode } from "@/lib/dashboard-auth";

const GET_EXACT = new Set(["v1/events", "v1/events/facets", "v1/incidents", "v1/workspaces", "v1/applications", "v1/auth/check", "v1/health", "v1/ready"]);
const UUID = "[0-9a-fA-F-]{36}";
const UNSCOPED_PATHS = new Set(["v1/workspaces", "v1/auth/check", "v1/health", "v1/ready"]);
const LAB_UNSCOPED = /^v1\/lab\/(catalog|simulate|ablation|impact)$/;

function allowed(method: string, path: string) {
  if (method === "GET") {
    return (
      GET_EXACT.has(path) ||
      new RegExp(`^v1/(incidents|applications|events)/${UUID}$`).test(path) ||
      new RegExp(`^v1/incidents/${UUID}/investigation$`).test(path) ||
      /^v1\/stats\/[a-zA-Z0-9/_-]+$/.test(path) ||
      path === "v1/lab/catalog" ||
      path === "v1/lab/ablation"
    );
  }
  if (method === "POST") {
    return (
      new RegExp(`^v1/incidents/${UUID}/(investigate|report)$`).test(path) ||
      path === "v1/lab/simulate" ||
      path === "v1/lab/impact" ||
      new RegExp(`^v1/lab/incidents/${UUID}/replay$`).test(path)
    );
  }
  if (method === "PATCH") return new RegExp(`^v1/incidents/${UUID}$`).test(path);
  return false;
}

interface WorkspaceOption {
  id: string;
  is_synthetic: boolean;
}

async function resolveDefaultWorkspace(backend: string, token: string): Promise<WorkspaceOption | null> {
  try {
    const res = await fetch(`${backend}/v1/workspaces`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as WorkspaceOption[];
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return rows.find((item) => !item.is_synthetic) ?? rows[0];
  } catch {
    return null;
  }
}

async function forward(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await context.params;
  const path = segments.join("/");
  const method = request.method.toUpperCase();
  if (!allowed(method, path)) {
    console.warn(`${method} /${path} 403`);
    return NextResponse.json({ error: "request_failed" }, { status: 403 });
  }
  const jar = await cookies();
  const mode = dashboardAuthMode();
  const token = mode === "off" ? process.env.ANALYST_API_TOKEN?.trim() : jar.get("sentinel_analyst")?.value;
  const backend = process.env.BACKEND_URL?.replace(/\/+$/, "");
  if (!token) {
    if (mode === "on") {
      console.warn(`${method} /${path} 401`);
      return NextResponse.json({ error: "access_key_rejected" }, { status: 401 });
    }
    console.warn(`${method} /${path} 503`);
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }
  if (!backend) {
    console.warn(`${method} /${path} 503`);
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }
  const target = new URL(`${backend}/${path}`);
  request.nextUrl.searchParams.forEach((value, key) => target.searchParams.append(key, value));

  let resolvedDefault: WorkspaceOption | null = null;
  if (!UNSCOPED_PATHS.has(path) && !LAB_UNSCOPED.test(path)) {
    const cookieWorkspace = jar.get("sentinel_workspace")?.value;
    const requestedWorkspace = target.searchParams.get("workspace_id");
    if (cookieWorkspace && new RegExp(`^${UUID}$`).test(cookieWorkspace)) {
      if (requestedWorkspace && requestedWorkspace !== cookieWorkspace) {
        console.warn(`${method} /${path} 403`);
        return NextResponse.json({ error: "request_failed" }, { status: 403 });
      }
      target.searchParams.set("workspace_id", cookieWorkspace);
    } else if (!requestedWorkspace) {
      resolvedDefault = await resolveDefaultWorkspace(backend, token);
      if (resolvedDefault) {
        target.searchParams.set("workspace_id", resolvedDefault.id);
      }
    }
  }

  const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: request.headers.get("accept") || "application/json" });
  const contentType = request.headers.get("content-type");
  if (contentType) headers.set("Content-Type", contentType);
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method,
      headers,
      body: method === "GET" ? undefined : await request.arrayBuffer(),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    console.warn(`${method} /${path} 502`);
    return NextResponse.json({ error: "cannot_reach_backend" }, { status: 502 });
  }
  console.info(`${method} /${path} ${upstream.status}`);
  if (!upstream.ok) {
    const code =
      upstream.status === 401
        ? "access_key_rejected"
        : upstream.status >= 500
          ? "backend_error"
          : "request_failed";
    return NextResponse.json({ error: code }, { status: upstream.status });
  }
  const responseHeaders = new Headers();
  for (const name of ["content-type", "content-disposition"]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  const nextResponse = new NextResponse(upstream.body, { status: upstream.status, headers: responseHeaders });
  if (resolvedDefault) {
    nextResponse.cookies.set("sentinel_workspace", resolvedDefault.id, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    nextResponse.cookies.set("sentinel_synthetic", resolvedDefault.is_synthetic ? "1" : "0", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  return nextResponse;
}

export const GET = forward;
export const POST = forward;
export const PATCH = forward;
