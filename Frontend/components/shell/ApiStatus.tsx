"use client";

import { useEffect, useRef, useState } from "react";
import { apiJson, subscribeBackendReachability } from "@/lib/api-client";
import { StatusDot } from "./StatusDot";

export function ApiStatus() {
  const [status, setStatus] = useState<"online" | "waking" | "offline" | "checking">("checking");
  const inFlight = useRef(false);

  useEffect(() => {
    let live = true;
    const unsubscribe = subscribeBackendReachability((next) => {
      if (live) setStatus(next);
    });
    const check = () => {
      if (document.hidden || inFlight.current) return;
      inFlight.current = true;
      apiJson<{ authorized?: boolean }>("/v1/auth/check", { retries: 1 })
        .then(() => {
          if (live) setStatus("online");
        })
        .catch(() => {
          if (live) setStatus("offline");
        })
        .finally(() => {
          inFlight.current = false;
        });
    };
    const onVisibility = () => {
      if (!document.hidden) check();
    };
    check();
    const timer = window.setInterval(check, 20_000);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      live = false;
      unsubscribe();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <StatusDot status={status} />;
}
