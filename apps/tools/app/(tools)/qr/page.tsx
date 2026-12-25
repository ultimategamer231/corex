import type { Metadata } from "next";
import { QrTool } from "@/components/qr/qr-tool";

export const metadata: Metadata = { title: "Make a QR code" };

export default function QrPage() {
  return <QrTool />;
}
