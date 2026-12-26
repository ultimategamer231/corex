"use client";

import { ChevronRight, FileText, type LucideIcon, QrCode, ReceiptText, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useDeviceWord } from "@/lib/device";
import { type OpenWork, openWork } from "@/lib/kept-items";
import { readEverything, storeVersion, subscribeStore } from "@/lib/store";
import { useKeeping } from "@/lib/use-draft";
import { useWarm } from "@/lib/warm";
import type { ToolId } from "@/content/tools";
import { ToolLink } from "./tool-link";

const icons: Record<ToolId, LucideIcon> = {
  qr: QrCode,
  invoices: ReceiptText,
  cv: FileText,
  pdf: FileText,
};

const clearSheet = () => import("./clear-sheet");
const ClearSheet = dynamic(clearSheet, { ssr: false });

/** Work that is saved on this phone, on the front page. Without any there is nothing here. */
export function GoOn() {
  const device = useDeviceWord();
  const version = useSyncExternalStore(subscribeStore, storeVersion, () => 0);
  const keeping = useKeeping();
  const [work, setWork] = useState<OpenWork[]>([]);
  const [clearing, setClearing] = useState<boolean>();
  // The window must also open when the internet is gone.
  useWarm(() => [clearSheet()]);
  useEffect(() => {
    let current = true;
    void readEverything().then((all) => {
      if (current) setWork(openWork(all));
    });
    return () => {
      current = false;
    };
  }, [version]);

  return (
    <>
      {work.length > 0 ? (
        <section aria-labelledby="go-on" className="bg-tint">
          <div className="mx-auto w-full max-w-[1200px] px-[clamp(16px,4vw,40px)] py-[clamp(44px,5vw,72px)]">
            <h2
              id="go-on"
              className="text-[clamp(28px,3vw,36px)] leading-[1.08] font-extrabold tracking-[-0.03em]"
            >
              Go on where you stopped
            </h2>
            <p className="mt-2 text-ink-soft">
              {keeping === "keep"
                ? `This is saved on this ${device} only.`
                : "This is not saved. It is lost when you close this page."}
            </p>
            <ul className="mt-5 max-w-[640px] border-b border-primary/25">
              {work.map((item) => {
                const Icon = icons[item.tool];
                return (
                  <li key={item.path} className="border-t border-primary/25">
                    <ToolLink
                      href={item.path}
                      className="group flex min-h-16 items-center gap-3.5 py-3"
                    >
                      <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold group-hover:underline group-hover:underline-offset-4">
                          {item.title}
                        </span>
                        <span className="block truncate text-[15px] text-ink-soft">
                          {item.text}
                        </span>
                      </span>
                      <ChevronRight className="size-5 shrink-0 text-primary" aria-hidden="true" />
                    </ToolLink>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              onClick={() => setClearing(true)}
              className="mt-4 inline-flex min-h-11 cursor-pointer items-center gap-2 font-bold underline decoration-border-strong underline-offset-4 hover:decoration-ink"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Clear everything
            </button>
          </div>
        </section>
      ) : null}
      {clearing === undefined ? null : <ClearSheet open={clearing} onOpenChange={setClearing} />}
    </>
  );
}
