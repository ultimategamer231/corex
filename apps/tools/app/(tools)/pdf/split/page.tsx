import type { Metadata } from "next";
import { AboutTool } from "@/components/about-tool";
import { SplitTool } from "@/components/pdf/split-tool";
import { jobMetadata } from "@/lib/seo";

export const metadata: Metadata = jobMetadata("split");

export default function SplitPage() {
  return (
    <>
      <SplitTool />
      <AboutTool tool="pdf" job="split" />
    </>
  );
}
