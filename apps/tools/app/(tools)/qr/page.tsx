import type { Metadata } from "next";
import { AboutTool } from "@/components/about-tool";
import { QrTool } from "@/components/qr/qr-tool";
import { toolMetadata } from "@/lib/seo";

export const metadata: Metadata = toolMetadata("qr");

export default function QrPage() {
  return (
    <>
      <QrTool />
      <AboutTool tool="qr" />
    </>
  );
}
