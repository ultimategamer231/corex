import type { Metadata } from "next";
import { InvoiceTool } from "@/components/invoice/invoice-tool";

export const metadata: Metadata = { title: "Make an invoice or a receipt" };

export default function InvoicesPage() {
  return <InvoiceTool />;
}
