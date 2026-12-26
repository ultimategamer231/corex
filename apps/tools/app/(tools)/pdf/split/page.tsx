import type { Metadata } from "next";
import { SplitTool } from "@/components/pdf/split-tool";
import { pdfJobs } from "@/content/pdf";

export const metadata: Metadata = { title: pdfJobs.split.name };

export default function SplitPage() {
  return <SplitTool />;
}
