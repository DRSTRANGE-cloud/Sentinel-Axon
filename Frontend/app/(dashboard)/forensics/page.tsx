import type { Metadata } from "next";
import ForensicsView from "@/features/forensics/components/ForensicsView";

export const metadata: Metadata = {
  title: "User Activity",
  description: "Review user and IP activity timelines returned by the Sentinel events API.",
};

export default function ForensicsPage() {
  return <ForensicsView />;
}
