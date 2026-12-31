"use client";

import { useState } from "react";
import { words } from "@/words";

const W = words.forecast;
const HEIGHT = 220;

export type ChartDay = {
  after: number;
  long: string;
  short: string;
  afterText: string;
  /** Only on a day when something moves. */
  inText: string | null;
  outText: string | null;
};

/**
 * The money day by day, as a line of steps. The line can be followed with a finger, the mouse or the
 * arrow keys; the same figures stand in the list below.
 */
export function ForecastChart({
  days,
  lines,
  limit,
}: {
  days: ChartDay[];
  /** From the lowest to the highest. */
  lines: { at: number; text: string }[];
  /** The amount below which the owner wants to be warned. */
  limit: number | null;
}) {
  const [at, setAt] = useState<number | null>(null);
  const shown = at === null ? undefined : days[at];
  const last = Math.max(1, days.length - 1);
  const low = lines[0]?.at ?? 0;
  const high = lines.at(-1)?.at ?? 1;
  const y = (value: number) => HEIGHT - ((value - low) / (high - low || 1)) * HEIGHT;
  const x = (i: number) => (i / last) * 100;
  const path = days
    .map((d, i) => (i === 0 ? `M0 ${y(d.after)}` : `H${x(i)} V${y(d.after)}`))
    .join(" ");
  // The first day, the last one and three between them.
  const marks = [...new Set([0, 0.25, 0.5, 0.75, 1].map((part) => Math.round(last * part)))];
  return (
    <figure>
      <p aria-live="polite" className="min-h-12 text-[15px] text-muted sm:min-h-6">
        {shown ? (
          <>
            <span className="font-semibold text-ink">{shown.long}</span>{" "}
            <span className="whitespace-nowrap">
              {W.after} <span className="font-semibold text-ink">{shown.afterText}</span>
            </span>{" "}
            {shown.inText ? (
              <span className="whitespace-nowrap">
                {W.in} <span className="font-semibold text-ink">{shown.inText}</span>
              </span>
            ) : null}{" "}
            {shown.outText ? (
              <span className="whitespace-nowrap">
                {W.out} <span className="font-semibold text-ink">{shown.outText}</span>
              </span>
            ) : null}
          </>
        ) : (
          W.chartHint
        )}
      </p>
      <div className="mt-4 flex">
        <div
          className="relative w-11 shrink-0 text-[13px] text-muted sm:w-14"
          style={{ height: HEIGHT }}
          aria-hidden="true"
        >
          {lines.map((l) => (
            <span
              key={l.at}
              className="absolute right-2 -translate-y-1/2 leading-none whitespace-nowrap sm:right-3"
              style={{ top: y(l.at) }}
            >
              {l.text}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            className="relative rounded-md has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-primary"
            style={{ height: HEIGHT }}
          >
            {lines.map((l) => (
              <span
                key={l.at}
                aria-hidden="true"
                className={`absolute inset-x-0 border-t ${l.at === 0 && low < 0 ? "border-border-strong" : "border-border"}`}
                style={{ top: y(l.at) }}
              />
            ))}
            <svg
              viewBox={`0 0 100 ${HEIGHT}`}
              preserveAspectRatio="none"
              className="absolute inset-0 size-full overflow-visible"
              aria-hidden="true"
            >
              <path
                d={`${path} V${y(Math.max(low, 0))} H0 Z`}
                className="fill-data-1/10"
                stroke="none"
              />
              <path
                d={path}
                fill="none"
                className="stroke-data-1"
                strokeWidth={2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {limit === null ? null : (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 border-t-2 border-dashed border-danger"
                style={{ top: y(limit) }}
              >
                <span className="absolute right-0 bottom-0.5 rounded bg-background px-1 text-[13px] text-danger">
                  {W.limitLine}
                </span>
              </span>
            )}
            {shown && at !== null ? (
              <>
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 border-l border-border-strong"
                  style={{ left: `${x(at)}%` }}
                />
                <span
                  aria-hidden="true"
                  className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-data-1"
                  style={{ left: `${x(at)}%`, top: y(shown.after) }}
                />
              </>
            ) : null}
            <input
              type="range"
              min={0}
              max={last}
              value={at ?? 0}
              aria-label={W.chart}
              aria-valuetext={`${(shown ?? days[0])?.long ?? ""}: ${(shown ?? days[0])?.afterText ?? ""}`}
              className="absolute inset-0 size-full cursor-crosshair touch-pan-y appearance-none opacity-0"
              onChange={(e) => setAt(Number(e.target.value))}
              onFocus={() => setAt((now) => now ?? 0)}
              onBlur={() => setAt(null)}
              onPointerMove={(e) => {
                const box = e.currentTarget.getBoundingClientRect();
                const part = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
                setAt(Math.round(part * last));
              }}
              onPointerLeave={(e) => {
                if (document.activeElement !== e.currentTarget) setAt(null);
              }}
            />
          </div>
          <div className="relative mt-2 h-5 text-[13px] text-muted" aria-hidden="true">
            {marks.map((i) => (
              <span
                key={i}
                className={`absolute whitespace-nowrap ${i === 0 ? "" : i === last ? "-translate-x-full" : "-translate-x-1/2"} ${i === 0 || i === last || i === marks[2] ? "" : "max-sm:hidden"}`}
                style={{ left: `${x(i)}%` }}
              >
                {days[i]?.short}
              </span>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}
