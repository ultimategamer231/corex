import type { Metadata } from "next";
import { AboutTool } from "@/components/about-tool";
import { JoinTool } from "@/components/pdf/join-tool";
import { jobMetadata } from "@/lib/seo";

export const metadata: Metadata = jobMetadata("join");

export default function JoinPage() {
  return (
    <>
      <JoinTool />
      <AboutTool tool="pdf" job="join" />
    </>
  );
}
