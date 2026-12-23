"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accessKey: key }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Login failed.");
      const next = new URLSearchParams(window.location.search).get("next") || "/";
      router.replace(next.startsWith("/") && !next.startsWith("//") ? next : "/");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Login failed."); }
    finally { setBusy(false); }
  }
  return <main className="grid min-h-screen place-items-center p-4 sm:p-6"><form onSubmit={submit} className="pane w-full max-w-md space-y-4 p-6"><h1 className="text-xl font-semibold">Sentinel Axon</h1><p className="text-sm text-text-muted">Enter the shared analyst access key.</p><label className="block space-y-2 text-sm">Access key<input autoComplete="current-password" type="password" value={key} onChange={(event) => setKey(event.target.value)} required className="min-h-[40px] w-full border border-border bg-background px-3 py-2" /></label>{error ? <p role="alert" className="text-sm text-severity-critical">{error}</p> : null}<button disabled={busy} className="min-h-[40px] w-full bg-accent px-3 py-2 font-semibold text-background disabled:opacity-60">{busy ? "Checking…" : "Continue"}</button></form></main>;
}
