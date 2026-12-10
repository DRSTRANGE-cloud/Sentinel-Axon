"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, Shield } from "lucide-react";
import { navItems } from "@/lib/nav";
import { ApiStatus } from "./ApiStatus";

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const title = navItems.find((item) => item.href === pathname)?.label ?? "Sentinel Axon";
  return <div className="min-h-screen bg-background text-foreground">
    {open ? <button aria-label="Close navigation" className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setOpen(false)} /> : null}
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-border bg-surface transition-transform lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
      <div className="flex h-14 items-center gap-2 border-b border-border px-4"><Shield className="h-5 w-5 text-accent"/><span className="font-semibold tracking-wide">Sentinel Axon</span></div>
      <nav aria-label="Main navigation" className="space-y-1 p-3">{navItems.filter((item) => item.enabled).map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} className={`flex items-center gap-3 border-l-2 px-3 py-2.5 text-sm ${active ? "border-accent bg-surface-raised text-accent" : "border-transparent text-text-muted hover:bg-surface-raised hover:text-foreground"}`}><Icon className="h-4 w-4"/>{label}</Link>;
      })}</nav>
    </aside>
    <div className="lg:pl-60">
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-background px-4 lg:px-6">
        <div className="flex items-center gap-3"><button className="text-text-muted lg:hidden" aria-label="Open navigation" onClick={() => setOpen(true)}><Menu className="h-5 w-5"/></button><h1 className="text-sm font-semibold">{title}</h1></div><ApiStatus />
      </header>
      <main className="p-4 lg:p-6">{children}</main>
    </div>
  </div>;
}
