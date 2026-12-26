import type { Metadata } from "next";
import { OrderTool } from "@/components/pdf/order-tool";
import { pdfJobs } from "@/content/pdf";

export const metadata: Metadata = { title: pdfJobs.order.name };

export default function OrderPage() {
  return <OrderTool />;
}
