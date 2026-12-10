import type { ReactNode } from "react";

export function DataTable({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto border border-border bg-surface"><table className="w-full border-collapse text-left">{children}</table></div>;
}
