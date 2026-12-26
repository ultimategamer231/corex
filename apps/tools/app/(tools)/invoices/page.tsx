import type { Metadata } from "next";
import { AboutTool } from "@/components/about-tool";
import { InvoiceTool } from "@/components/invoice/invoice-tool";
import { toolMetadata } from "@/lib/seo";

export const metadata: Metadata = toolMetadata("invoices");

export default function InvoicesPage() {
  return (
    <>
      <InvoiceTool />
      <AboutTool tool="invoices" />
    </>
  );
}
