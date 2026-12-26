"use client";

import { useOnlineStatus } from "@corex/ui/shell";
import { cn } from "@corex/ui/lib/utils";
import { CircleAlert, CloudOff, HardDrive, Trash2, WifiOff } from "lucide-react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useDeviceWord } from "@/lib/device";
import { useKeeping } from "@/lib/use-draft";
import { useWarm } from "@/lib/warm";

const clearSheet = () => import("./clear-sheet");
const ownSheet = () => import("./own-computer").then((m) => m.OwnSheet);
const ClearSheet = dynamic(clearSheet, { ssr: false });
const OwnSheet = dynamic(ownSheet, { ssr: false });

/** Always in sight on every tool: what is kept here, and the way to remove it (TOOL-04). */
export function KeptBar() {
  // The PDF tools never keep the opened file.
  const file = usePathname().startsWith("/pdf");
  const keeping = useKeeping();
  const online = useOnlineStatus();
  const device = useDeviceWord();
  // Both windows load after the page, and stay for their closing movement.
  useWarm(() => [clearSheet(), ownSheet()]);
  const [clearing, setClearing] = useState<boolean>();
  const [asking, setAsking] = useState<boolean>();

  const saved = {
    icon: HardDrive,
    text: `Saved on this ${device} only`,
    tone: "text-primary-dark",
  };
  const nothing = {
    icon: CloudOff,
    text: `Nothing is kept on this ${device}`,
    tone: "text-ink",
  };
  const stays = {
    ...saved,
    text: device === "phone" ? "Your file stays here" : "Your file stays on this computer",
  };
  const state = !online
    ? { icon: WifiOff, text: "No internet, still works", tone: "text-warning" }
    : file
      ? stays
      : keeping === "failed"
        ? { icon: CircleAlert, text: `This ${device} cannot save`, tone: "text-warning" }
        : keeping === "memory" || keeping === "ask"
          ? nothing
          : saved;
  const Icon = state.icon;
  return (
    <div
      className={cn(
        "border-b",
        online && (file || keeping !== "failed")
          ? "border-primary/15 bg-tint"
          : "border-notice-border bg-warning-subtle",
      )}
    >
      <div className="mx-auto flex min-h-12 w-full max-w-[1200px] items-center justify-between gap-2 px-[clamp(16px,4vw,40px)]">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <p role="status" className={cn("flex min-w-0 items-center gap-2", state.tone)}>
            <Icon className="size-[17px] shrink-0" aria-hidden="true" />
            {state.text}
          </p>
          {!file && device === "computer" && (keeping === "keep" || keeping === "memory") ? (
            <button
              type="button"
              onClick={() => setAsking(true)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 font-bold text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink"
            >
              Change
            </button>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => setClearing(true)}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-bold text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink"
        >
          <Trash2 className="size-4" aria-hidden="true" />
          Clear everything
        </button>
      </div>
      {clearing === undefined ? null : <ClearSheet open={clearing} onOpenChange={setClearing} />}
      {asking === undefined ? null : <OwnSheet open={asking} onOpenChange={setAsking} />}
    </div>
  );
}
