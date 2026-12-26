import type { Metadata } from "next";
import { PdfStart } from "@/components/pdf/pdf-start";

export const metadata: Metadata = { title: "PDF tools" };

export default function PdfPage() {
  return <PdfStart />;
}
