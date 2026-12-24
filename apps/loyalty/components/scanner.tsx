"use client";

import { ScanButton as SharedScanButton } from "@corex/product/components/scanner";
import { readScan } from "@/lib/codes";

const TEXTS = {
  title: "Scan the guest's code",
  description: "The camera looks for the code on the guest's phone and closes by itself.",
  start: "Hold the guest's code in front of the camera.",
};

function read(text: string) {
  const scan = readScan(text);
  if (scan.type === "guest") return { code: scan.code };
  return {
    hint:
      scan.type === "place"
        ? "That is the code for guests to join. Scan the one on the guest's phone."
        : "That is not a guest's code.",
  };
}

/** The scan button beside the code field. */
export function ScanButton({ onCode }: { onCode: (code: string) => void }) {
  return <SharedScanButton texts={TEXTS} read={read} onCode={onCode} />;
}
