import type { Metadata } from "next";
import LabClient from "@/features/lab/LabClient";

export const metadata: Metadata = {
  title: "Detection Lab",
  description: "Read-only sandbox for testing detection rules against attack and normal-traffic scenarios.",
};

export default function LabPage() {
  return <LabClient />;
}
