"use client";

import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api-client";
import { StatusDot } from "./StatusDot";

export function ApiStatus() {
  const [status, setStatus] = useState<"online" | "offline" | "checking">("checking");
  useEffect(() => {
    let live = true;
    const check = () => apiJson<{ authorized?: boolean }>("/v1/auth/check").then(() => { if (live) setStatus("online"); }).catch(() => { if (live) setStatus("offline"); });
    void check();
    const timer = window.setInterval(check, 15000);
    return () => { live = false; window.clearInterval(timer); };
  }, []);
  return <StatusDot status={status} />;
}
