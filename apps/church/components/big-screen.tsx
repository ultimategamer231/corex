"use client";

import { Button } from "@corex/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { cn } from "@corex/ui/lib/utils";
import { ChevronLeft, ChevronRight, Presentation, X } from "lucide-react";
import { useState } from "react";

/** Long verses get smaller letters, so the longest one still fits a projector. */
const size = (length: number) =>
  length < 90
    ? "text-[clamp(1.75rem,6.5vw,7rem)]"
    : length < 190
      ? "text-[clamp(1.5rem,4.8vw,5.25rem)]"
      : length < 340
        ? "text-[clamp(1.25rem,3.7vw,4rem)]"
        : "text-[clamp(1.1rem,2.9vw,3.1rem)]";

const NEXT = ["ArrowRight", "ArrowDown", "PageDown", " "];
const BEFORE = ["ArrowLeft", "ArrowUp", "PageUp"];
const press =
  "inline-flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-lg px-3 font-semibold text-white outline-offset-2 outline-white hover:bg-white/10 disabled:opacity-40";

/** One verse at a time over the whole screen, for a projector. Arrow keys go on and back. */
export function BigScreen({
  chapter,
  verses,
  from,
}: {
  chapter: string;
  verses: readonly string[];
  from: number;
}) {
  const [open, setOpen] = useState(false);
  const [verse, setVerse] = useState(from);
  const go = (to: number) => setVerse(Math.min(verses.length, Math.max(1, to)));
  const text = verses[verse - 1] ?? "";
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setVerse(from);
          // A phone or an old browser may say no: the text covers the page all the same.
          document.documentElement.requestFullscreen?.().catch(() => undefined);
        } else if (document.fullscreenElement) void document.exitFullscreen();
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="secondary" disabled={verses.length === 0}>
          <Presentation aria-hidden="true" />
          Show on a big screen
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        onKeyDown={(e) => {
          // A space on a button presses that button.
          if (e.key === " " && e.target instanceof HTMLButtonElement) return;
          if (NEXT.includes(e.key)) go(verse + 1);
          else if (BEFORE.includes(e.key)) go(verse - 1);
          else return;
          e.preventDefault();
        }}
        className="inset-0 flex h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 bg-primary-darker p-4 text-white md:p-8"
      >
        <div className="flex items-center justify-between gap-4">
          <DialogTitle className="font-display text-xl font-extrabold text-white md:text-4xl">
            {chapter}:{verse}
          </DialogTitle>
          <DialogClose className={press}>
            <X aria-hidden="true" className="size-6" />
            Close
          </DialogClose>
        </div>
        <DialogDescription className="sr-only">
          The arrow keys show the next verse and the one before.
        </DialogDescription>
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto py-4">
          <p
            aria-live="polite"
            className={cn(
              "max-w-[22em] text-center leading-[1.3] font-semibold text-balance",
              size(text.length),
            )}
          >
            {text}
          </p>
        </div>
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            className={press}
            disabled={verse <= 1}
            onClick={() => go(verse - 1)}
          >
            <ChevronLeft aria-hidden="true" className="size-6" />
            Before
          </button>
          <p className="text-on-dark">King James Version</p>
          <button
            type="button"
            className={press}
            disabled={verse >= verses.length}
            onClick={() => go(verse + 1)}
          >
            Next
            <ChevronRight aria-hidden="true" className="size-6" />
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
