"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogOut, Menu, Shield, X } from "lucide-react";
import { navItems } from "@/lib/nav";
import { apiJson } from "@/lib/api-client";
import { ApiStatus } from "./ApiStatus";

interface Workspace {
  id: string;
  name: string;
  is_synthetic: boolean;
}

export function DashboardShell({ children, openAccess }: { children: React.ReactNode; openAccess: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [synthetic, setSynthetic] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([
      apiJson<Workspace[]>("/v1/workspaces"),
      fetch("/api/workspace", { cache: "no-store" }).then((r) => r.json() as Promise<{ id?: string; isSynthetic?: boolean }>),
    ])
      .then(([rows, selection]) => {
        if (!live || !rows.length) return;
        const selected = rows.find((w) => w.id === selection.id) ?? rows.find((w) => !w.is_synthetic) ?? rows[0];
        setSynthetic(Boolean(selected.is_synthetic));
        if (selection.id !== selected.id || Boolean(selection.isSynthetic) !== Boolean(selected.is_synthetic)) {
          void fetch("/api/workspace", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: selected.id, isSynthetic: selected.is_synthetic }),
          }).catch(() => undefined);
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  // Close mobile navigation drawer on Escape key.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function logout() {
    if (!openAccess) {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
    }
  }

  const isNavActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  const title = pathname.startsWith("/incidents/")
    ? "Incident Details"
    : pathname === "/forensics"
      ? "User Activity"
      : navItems.find((item) => isNavActive(item.href))?.label ?? "Sentinel Axon";

  return (
    <div className="min-h-screen bg-background text-foreground">
      {open ? (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-black/60 transition-opacity duration-200 motion-reduce:transition-none lg:hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-60 max-w-[82vw] flex-col border-r border-border bg-surface transition-transform duration-200 ease-out motion-reduce:transition-none lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-border px-4">
          <Link href="/" onClick={() => setOpen(false)} className="flex items-center gap-2 text-foreground">
            <Shield className="h-5 w-5 shrink-0 text-accent" />
            <span className="font-semibold tracking-wide">Sentinel Axon</span>
          </Link>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close navigation menu"
            className="flex h-[40px] w-[40px] items-center justify-center rounded text-text-muted hover:bg-surface-raised hover:text-foreground lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Main navigation" className="flex-1 space-y-1 overflow-y-auto p-3">
          {navItems.filter((item) => item.enabled).map(({ href, label, icon: Icon }) => {
            const active = isNavActive(href);

            return (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-10 items-center gap-3 border-l-2 px-3 py-2 text-sm transition-colors duration-150 motion-reduce:transition-none ${
                  active
                    ? "border-accent bg-surface-raised font-medium text-accent"
                    : "border-transparent text-text-muted hover:bg-surface-raised hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </nav>

        {(synthetic || openAccess) ? (
          <div className="space-y-1.5 border-t border-border p-3 sm:hidden">
            {synthetic ? (
              <span className="inline-block border border-severity-medium px-2 py-0.5 text-[10px] font-semibold text-severity-medium">
                Synthetic data
              </span>
            ) : null}
            {openAccess ? (
              <span className="inline-block border border-border px-2 py-0.5 text-[10px] font-semibold text-text-muted">
                Open access
              </span>
            ) : null}
          </div>
        ) : null}
      </aside>

      <div className="min-w-0 lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-border bg-background/95 px-3 backdrop-blur-xs sm:px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded text-text-muted hover:bg-surface-raised hover:text-foreground lg:hidden"
              aria-label="Open navigation"
              aria-expanded={open}
              onClick={() => setOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-sm font-semibold">{title}</h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {synthetic ? (
              <span className="hidden border border-severity-medium px-2 py-0.5 text-[10px] font-semibold text-severity-medium sm:inline-flex">
                Synthetic data
              </span>
            ) : null}
            {openAccess ? (
              <span className="hidden border border-border px-2 py-0.5 text-[10px] font-semibold text-text-muted sm:inline-flex">
                Open access
              </span>
            ) : null}
            <ApiStatus />

            {!openAccess ? (
              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                className="flex h-9 w-9 items-center justify-center rounded text-text-muted hover:bg-surface-raised hover:text-foreground"
              >
                <LogOut className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </header>

        <main className="min-w-0 p-3 sm:p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
