"use client";

import { buttonVariants } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { Download, FileUp } from "lucide-react";
import { useState, useTransition } from "react";
import { readStartingFile } from "@/app/(app)/starting-balances/actions";
import { Working } from "@/components/spinner";
import type { LineRow, OpenRow } from "@/lib/starting";
import { words } from "@/words";

const W = words.starting;
const SHOWN = 5;

/** Reads a list from a file into the rows below. Nothing is booked by it (FIN-29). */
export function FileButton({
  what,
  label,
  onLines,
  onOpen,
}: {
  what: "lines" | "open" | "bills";
  label: string;
  onLines?: (rows: LineRow[]) => void;
  onOpen?: (rows: OpenRow[]) => void;
}) {
  const [reading, start] = useTransition();
  const [said, setSaid] = useState<{ text: string; list?: string[]; wrong?: boolean }>();
  function read(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.set("what", what);
    form.set("file", file);
    // The same file can be chosen again after it was changed.
    input.value = "";
    start(async () => {
      const result = await readStartingFile(form).catch(() => ({ error: W.errors.unreadable }));
      if ("error" in result) return setSaid({ text: result.error, wrong: true });
      const n = "lines" in result ? result.lines.length : result.open.length;
      if ("lines" in result) onLines?.(result.lines);
      else onOpen?.(result.open);
      const out = result.leftOut;
      setSaid({
        text: [W.read(n), out.length > 0 ? W.leftOut(out.length) : ""].filter(Boolean).join(" "),
        list: out.slice(0, SHOWN).map((o) => W.row(o.line, o.why)),
      });
    });
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2.5">
        <label
          className={cn(
            buttonVariants({ variant: "secondary" }),
            "relative cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
          )}
        >
          {reading ? (
            <Working>{words.buttons.working}</Working>
          ) : (
            <>
              <FileUp aria-hidden="true" />
              {W.file}
            </>
          )}
          <input
            type="file"
            aria-label={`${W.file}: ${label}`}
            accept=".xlsx,.csv,.txt"
            disabled={reading}
            className="absolute -inset-0.5 cursor-pointer opacity-0"
            onChange={(e) => read(e.currentTarget)}
          />
        </label>
        <a
          href={`/starting-balances/template?what=${what}`}
          className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline-offset-[3px] hover:underline"
        >
          <Download className="size-[18px]" aria-hidden="true" />
          {W.template}
          <span className="sr-only">{`: ${label}`}</span>
        </a>
      </div>
      <div
        role="status"
        className={cn("text-[15px]", said?.wrong ? "text-danger" : "text-ink-soft")}
      >
        {said ? <p className="mt-2">{said.text}</p> : null}
        {said?.list?.length ? (
          <ul className="mt-1 list-disc pl-5">
            {said.list.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
