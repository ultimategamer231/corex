"use client";

import { Button } from "@corex/ui/components/button";
import { Sheet, SheetClose } from "@corex/ui/components/sheet";
import { Archive, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useDeviceWord } from "@/lib/device";
import { signOutHere } from "@/lib/account";
import { type KeptItem, keptItems } from "@/lib/kept-items";
import { saveBackup } from "@/lib/make-backup";
import { clearEverything, readEverything } from "@/lib/store";
import { BottomSheet } from "./bottom-sheet";

export default function ClearSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {open ? <Clear onDone={() => onOpenChange(false)} /> : null}
    </Sheet>
  );
}

function Clear({ onDone }: { onDone: () => void }) {
  const device = useDeviceWord();
  const [items, setItems] = useState<KeptItem[]>();
  const [papers, setPapers] = useState(0);
  const [backup, setBackup] = useState<"ask" | "saved" | "half" | "failed">("ask");
  const [state, setState] = useState<"ask" | "busy" | "failed">("ask");
  useEffect(() => {
    void readEverything().then((all) => {
      setItems(keptItems(all));
      setPapers(all.documents.length);
    });
  }, []);

  async function save() {
    try {
      setBackup((await saveBackup()).whole ? "saved" : "half");
    } catch {
      setBackup("failed");
    }
  }

  async function clear() {
    setState("busy");
    try {
      signOutHere();
      await clearEverything();
      onDone();
    } catch {
      setState("failed");
    }
  }

  return (
    <BottomSheet title={`Clear everything on this ${device}?`}>
      {items === undefined ? null : items.length === 0 ? (
        <p className="mt-3">Nothing of yours is saved here yet.</p>
      ) : (
        <>
          <p className="mt-3">This removes for good:</p>
          <ul className="mt-3 border-b border-border">
            {items.map((item) => (
              <li
                key={item.label}
                className="flex justify-between gap-4 border-t border-border py-3"
              >
                <span className="min-w-0 break-words">{item.label}</span>
                <b className="tabular-nums">{item.count}</b>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-4 text-[15px] text-ink-soft">
        Files you already downloaded stay in your Downloads.
      </p>
      {papers > 0 ? (
        <div className="mt-4 rounded-xl bg-tint p-4 text-[15px] text-primary-dark">
          <p role="status">
            {backup === "saved"
              ? "The backup is in your Downloads. With it you can put everything back later, also on another phone."
              : backup === "half"
                ? "The browser did not let us read everything, so the backup is not complete. Close other pages of Corex Tools and try again."
                : backup === "failed"
                  ? "The backup could not be made. Check your internet and try again."
                  : "Do you still need your invoices and receipts? Save a backup first."}
          </p>
          {backup === "saved" ? null : (
            <Button variant="outline" className="mt-3 w-full" onClick={() => void save()}>
              <Archive aria-hidden="true" />
              Save a backup first
            </Button>
          )}
        </div>
      ) : null}
      {state === "failed" ? (
        <p role="alert" className="mt-4 font-semibold text-danger">
          The browser did not let us clear it. Open the browser&apos;s settings and delete the data
          of this website there.
        </p>
      ) : null}
      <div className="mt-5 flex flex-col gap-2.5">
        <Button
          variant="danger"
          size="lg"
          disabled={state === "busy" || items === undefined}
          onClick={() => void clear()}
        >
          <Trash2 aria-hidden="true" />
          Clear everything
        </Button>
        <SheetClose asChild>
          <Button variant="ghost" size="lg">
            Keep it
          </Button>
        </SheetClose>
      </div>
    </BottomSheet>
  );
}
