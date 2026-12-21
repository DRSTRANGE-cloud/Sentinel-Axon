import { Activity, FileText, FlaskConical, SearchCheck, ShieldAlert, Boxes } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  enabled: boolean;
}

export const navItems: NavItem[] = [
  { href: "/", label: "Overview", icon: Activity, enabled: true },
  { href: "/incidents", label: "Incidents", icon: ShieldAlert, enabled: true },
  { href: "/logs", label: "Logs", icon: FileText, enabled: true },
  { href: "/forensics", label: "Forensics", icon: SearchCheck, enabled: true },
  { href: "/applications", label: "Applications", icon: Boxes, enabled: true },
  { href: "/lab", label: "Detection Lab", icon: FlaskConical, enabled: true },
];

export function getFirstEnabledNavItem() {
  const item = navItems.find(({ enabled }) => enabled);
  if (!item) throw new Error("No enabled navigation item is configured.");
  return item;
}
