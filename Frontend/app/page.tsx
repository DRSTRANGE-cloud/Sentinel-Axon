import { redirect } from "next/navigation";
import { getFirstEnabledNavItem } from "@/lib/nav";

export default function HomePage() {
  redirect(getFirstEnabledNavItem().href);
}
