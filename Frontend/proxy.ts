import { NextRequest, NextResponse } from "next/server";
import { dashboardAuthMode, hasDashboardToken } from "@/lib/dashboard-auth";

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path.startsWith("/_next/") || path === "/favicon.ico") return NextResponse.next();
  if (dashboardAuthMode() === "off") {
    if (path.startsWith("/api/auth/")) return NextResponse.json({ error: "Not found." }, { status: 404 });
    if (path === "/login") return NextResponse.redirect(new URL("/", request.url));
    if (!hasDashboardToken() && path !== "/configuration-error" && !path.startsWith("/api/")) return NextResponse.rewrite(new URL("/configuration-error", request.url));
    return NextResponse.next();
  }
  if (path.startsWith("/api/auth/") || path.startsWith("/api/backend/") || path === "/login") return NextResponse.next();
  if (!request.cookies.get("sentinel_analyst")?.value) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", path);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
