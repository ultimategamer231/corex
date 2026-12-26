import type { Metadata } from "next";
import { AboutTool } from "@/components/about-tool";
import { OrderTool } from "@/components/pdf/order-tool";
import { jobMetadata } from "@/lib/seo";

export const metadata: Metadata = jobMetadata("order");

export default function OrderPage() {
  return (
    <>
      <OrderTool />
      <AboutTool tool="pdf" job="order" />
    </>
  );
}
