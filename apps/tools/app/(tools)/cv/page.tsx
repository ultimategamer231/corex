import type { Metadata } from "next";
import { AboutTool } from "@/components/about-tool";
import { CvTool } from "@/components/cv/cv-tool";
import { toolMetadata } from "@/lib/seo";

export const metadata: Metadata = toolMetadata("cv");

export default function CvPage() {
  return (
    <>
      <CvTool />
      <AboutTool tool="cv" />
    </>
  );
}
