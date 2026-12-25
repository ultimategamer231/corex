import type { Metadata } from "next";
import { QrTool } from "@/components/qr/qr-tool";
import { Panel, ToolPage } from "@/components/tool-page";

export const metadata: Metadata = { title: "Make a QR code" };

export default function QrPage() {
  return (
    <ToolPage title="Make a QR code" trail={[{ name: "QR codes" }]}>
      <Panel>
        <QrTool />
      </Panel>
    </ToolPage>
  );
}
