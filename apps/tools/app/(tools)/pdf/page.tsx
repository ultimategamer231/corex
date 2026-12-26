import type { Metadata } from "next";
import { AboutTool } from "@/components/about-tool";
import { PdfStart } from "@/components/pdf/pdf-start";
import { toolMetadata } from "@/lib/seo";

export const metadata: Metadata = toolMetadata("pdf");

export default function PdfPage() {
  return (
    <>
      <PdfStart />
      <AboutTool tool="pdf" />
    </>
  );
}
