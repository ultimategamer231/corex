"use client";

import { cn } from "@corex/ui/lib/utils";
import { useState } from "react";
import { words } from "@/words";

const W = words.home;

export type InOutMonth = {
  key: string;
  short: string;
  long: string;
  in: number;
  out: number;
  inText: string;
  outText: string;
  /** Still running. */
  running: boolean;
};

const HEIGHT = 200;

/** Money in and money out, two bars for each month. Every month can be pointed at or tabbed to. */
export function InOutChart({
  months,
  lines,
  top,
}: {
  months: InOutMonth[];
  lines: { at: number; text: string }[];
  top: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const shown = active === null ? undefined : months[active];
  const height = (value: number) => (value <= 0 ? 0 : Math.max(2, (value / top) * HEIGHT));
  return (
    <figure>
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-[15px]">
        <p aria-live="polite" className="min-h-6 text-muted">
          {shown ? (
            <>
              <span className="font-semibold text-ink">{shown.long}</span>{" "}
              <span className="whitespace-nowrap">
                {W.in} <span className="font-semibold text-ink">{shown.inText}</span>
              </span>{" "}
              <span className="whitespace-nowrap">
                {W.out} <span className="font-semibold text-ink">{shown.outText}</span>
              </span>
            </>
          ) : (
            W.hint
          )}
        </p>
        <p className="flex gap-4" aria-hidden="true">
          <span className="inline-flex items-center gap-2">
            <span className="size-3 rounded-[3px] bg-data-1" />
            {W.in}
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="size-3 rounded-[3px] bg-data-2" />
            {W.out}
          </span>
        </p>
      </div>
      <div className="relative mt-6 -ml-2 flex sm:ml-0">
        <div className="relative w-9 shrink-0 text-[13px] text-muted sm:w-12" aria-hidden="true">
          {lines.map((line) => (
            <span
              key={line.at}
              className="absolute right-1.5 translate-y-1/2 leading-none whitespace-nowrap sm:right-2.5"
              style={{ bottom: (line.at / top) * HEIGHT + 44 }}
            >
              {line.text}
            </span>
          ))}
        </div>
        <div className="relative flex min-w-0 flex-1">
          {lines.map((line) => (
            <span
              key={line.at}
              aria-hidden="true"
              className="absolute inset-x-0 border-t border-border"
              style={{ bottom: (line.at / top) * HEIGHT + 44 }}
            />
          ))}
          {months.map((m, i) => (
            <button
              key={m.key}
              type="button"
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className="group relative flex min-w-0 flex-1 cursor-default flex-col items-center rounded-md hover:bg-tint/50"
            >
              <span className="flex items-end gap-0.5" style={{ height: HEIGHT }}>
                <span
                  className={cn("w-3 rounded-t-[4px] bg-data-1 sm:w-5", m.running && "opacity-55")}
                  style={{ height: height(m.in) }}
                />
                <span
                  className={cn("w-3 rounded-t-[4px] bg-data-2 sm:w-5", m.running && "opacity-55")}
                  style={{ height: height(m.out) }}
                />
              </span>
              <span className="h-11 pt-2 text-[13px] leading-tight text-muted">
                {m.short}
                {m.running ? <span className="block"> {W.soFar}</span> : null}
                <span className="sr-only">{W.bar(m.inText, m.outText)}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </figure>
  );
}
