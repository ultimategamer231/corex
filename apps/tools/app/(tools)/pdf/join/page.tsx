import type { Metadata } from "next";
import { JoinTool } from "@/components/pdf/join-tool";
import { pdfJobs } from "@/content/pdf";

export const metadata: Metadata = { title: pdfJobs.join.name };

export default function JoinPage() {
  return <JoinTool />;
}
