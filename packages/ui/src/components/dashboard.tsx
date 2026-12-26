import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { cn } from "../lib/utils";

const card = "flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-background p-5";

/** A titled dashboard card, with an optional link to the full page. */
export function Panel({
  id,
  title,
  caption,
  link,
  className,
  children,
}: {
  id: string;
  title: string;
  caption?: string;
  link?: { href: string; label: string };
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn(card, className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 id={id} className="font-display text-lg font-bold text-ink">
            {title}
          </h2>
          {caption ? <p className="text-sm text-muted">{caption}</p> : null}
        </div>
        {link ? (
          <Link
            href={link.href}
            className="-my-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-end text-sm font-semibold text-primary underline underline-offset-4 hover:text-primary-dark"
          >
            {link.label}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function niceMax(value: number): number {
  if (value <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) if (step * power >= value) return step * power;
  return 10 * power;
}

export type Bar = {
  label: string;
  value: number;
  text: string;
  /** Under the column instead of the label; "" leaves the place empty, for many columns. */
  tick?: string;
  /** Part of the value, drawn on top in the second color. Needs `parts`. */
  top?: number;
};

/**
 * One series as columns with a scale. The value shows on hover; a hidden table holds
 * every value for screen readers. With `parts` each column shows two of them.
 */
export function BarSeries({
  id,
  title,
  caption,
  bars,
  parts,
  unit,
  className,
}: {
  id: string;
  title: string;
  caption?: string;
  bars: Bar[];
  /** Names of the lower and the upper part, for example ["Members", "Guests"]. */
  parts?: readonly [string, string];
  /** Column heading in the screen-reader table, for example "Collected". */
  unit: string;
  className?: string;
}) {
  const top = niceMax(Math.max(0, ...bars.map((b) => b.value)));
  const ticks = [top, top / 2, 0];
  const compact = (n: number) =>
    n >= 1_000_000 ? `${n / 1_000_000}M` : n >= 1_000 ? `${n / 1_000}K` : String(n);
  return (
    <Panel id={id} title={title} caption={caption} className={cn("overflow-hidden", className)}>
      {parts ? (
        <ul className="-mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
          {parts.map((name, i) => (
            <li key={name} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={cn("size-3 rounded-[3px]", i === 0 ? "bg-primary" : "bg-data-2")}
              />
              {name}
            </li>
          ))}
        </ul>
      ) : null}
      <div aria-hidden="true" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
        <div className="flex h-40 flex-col justify-between text-right text-xs text-muted tabular-nums">
          {ticks.map((t) => (
            <span key={t}>{compact(t)}</span>
          ))}
        </div>
        <div className="relative h-40">
          {ticks.map((t) => (
            <div
              key={t}
              className={cn(
                "absolute inset-x-0 border-t",
                t === 0 ? "border-border-strong" : "border-dashed border-border-subtle",
              )}
              style={{ bottom: `${(t / top) * 100}%` }}
            />
          ))}
          <div className="absolute inset-0 flex items-end gap-1.5 sm:gap-2">
            {bars.map((b) => (
              <div
                key={b.label}
                className="group relative flex h-full min-w-0 flex-1 flex-col justify-end"
              >
                {parts ? (
                  <span className="mb-1 text-center text-[13px] font-semibold text-ink">
                    {b.value.toLocaleString("en-US")}
                  </span>
                ) : null}
                <div
                  className="flex w-full flex-col gap-0.5"
                  style={{ height: `${Math.max((b.value / top) * 100, b.value > 0 ? 2 : 0)}%` }}
                >
                  {parts && b.top ? (
                    <div
                      className="min-h-1 shrink-0 rounded-t-[4px] bg-data-2"
                      style={{ height: `${(b.top / b.value) * 100}%` }}
                    />
                  ) : null}
                  <div
                    className={cn(
                      "w-full flex-1 bg-primary transition-colors group-hover:bg-primary-dark",
                      !(parts && b.top) && "rounded-t-[4px]",
                    )}
                  />
                </div>
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 hidden -translate-x-1/2 rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-white shadow-md group-hover:block">
                  {b.label}: {b.text}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div />
        <div className="mt-2 flex gap-1.5 text-xs text-muted sm:gap-2">
          {bars.map((b) => (
            <span
              key={b.label}
              className={cn(
                "min-w-0 flex-1 leading-tight",
                b.tick === undefined
                  ? "overflow-hidden text-center"
                  : "flex justify-center whitespace-nowrap",
              )}
            >
              {b.tick ?? b.label}
            </span>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            <th scope="col">{unit}</th>
          </tr>
        </thead>
        <tbody>
          {bars.map((b) => (
            <tr key={b.label}>
              <th scope="row">{b.label}</th>
              <td>{b.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

/** Rows with a count and a bar: students by program or level, visits by reason. */
export function ShareList({
  id,
  title,
  rows,
  empty,
  className,
}: {
  id: string;
  title: string;
  /** `detail` says what the row covers, for example "Grades 1 to 6". */
  rows: { label: string; detail?: string; value: number }[];
  empty: string;
  className?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Panel id={id} title={title} className={className}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.label} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-ink" title={r.label}>
                  {r.detail ? (
                    <>
                      <span className="font-semibold">{r.label}</span>{" "}
                      <span className="text-muted">{r.detail}</span>
                    </>
                  ) : (
                    r.label
                  )}
                </span>
                <span className="shrink-0 font-semibold text-ink tabular-nums">
                  {r.value.toLocaleString("en-US")}
                </span>
              </div>
              <div aria-hidden="true" className="h-2 rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${(r.value / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

export type AttentionItem = {
  icon: React.ReactNode;
  title: string;
  detail?: string;
  /** Left out when this person can only know about it. */
  href?: string;
  /** Button text, for example "Review". */
  action: string;
};

/** What is waiting for this person, each with a button that goes straight there. */
export function AttentionList({
  id,
  title = "Needs your attention",
  items,
  empty = "Nothing is waiting for you.",
  className,
}: {
  id: string;
  title?: string;
  items: AttentionItem[];
  empty?: string;
  className?: string;
}) {
  return (
    <Panel id={id} title={title} className={cn("gap-2", className)}>
      {items.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle">
          {items.map((item) => (
            <li key={item.title} className="relative flex items-center gap-3 py-3">
              <span
                aria-hidden="true"
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-warning-subtle text-warning [&_svg]:size-5"
              >
                {item.icon}
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold text-ink">{item.title}</span>
                {item.detail ? <span className="text-sm text-muted">{item.detail}</span> : null}
              </div>
              {item.href ? (
                <Link
                  href={item.href}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center text-sm font-semibold text-primary after:absolute after:inset-0 hover:border-primary sm:rounded-lg sm:border-[1.5px] sm:border-border-strong sm:bg-background sm:px-3.5 sm:after:hidden"
                >
                  <span className="max-sm:sr-only">{item.action}</span>
                  <span className="sr-only">: {item.title}</span>
                  <ChevronRight aria-hidden="true" className="size-5 text-muted sm:hidden" />
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export type Point = { label: string; value: number; text: string };

/**
 * One rate over time as a line, 0 to 100. The scale starts just below the lowest value,
 * so small changes show; the last value and the lowest are written beside their points,
 * every value shows on hover and in a hidden table.
 */
export function RateLine({
  id,
  title,
  caption,
  link,
  points,
  unit,
  empty,
  className,
}: {
  id: string;
  title: string;
  caption?: string;
  link?: { href: string; label: string };
  points: Point[];
  /** Column heading in the screen-reader table, for example "Attendance". */
  unit: string;
  empty: string;
  className?: string;
}) {
  const values = points.map((p) => p.value);
  const lowest = Math.min(...values);
  const floor = Math.max(0, Math.min(80, Math.floor((lowest - 2) / 10) * 10));
  const ticks = [100, (100 + floor) / 2, floor];
  const x = (i: number) => ((i + 0.5) / points.length) * 100;
  const y = (value: number) => ((100 - value) / (100 - floor)) * 100;
  const last = points.length - 1;
  const low = values.indexOf(lowest);
  // Beside each other the two labels would overlap; the last value matters more.
  const marked = last - low > 1 ? [low, last] : [last];
  return (
    <Panel id={id} title={title} caption={caption} link={link} className={className}>
      {points.length < 2 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <>
          <div aria-hidden="true" className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
            <div className="flex h-40 flex-col justify-between text-right text-xs text-muted tabular-nums">
              {ticks.map((t, i) => (
                <span
                  key={t}
                  className={cn("leading-none", i === 0 && "-mt-1.5", i === 2 && "-mb-1.5")}
                >
                  {t}%
                </span>
              ))}
            </div>
            <div className="relative h-40">
              {ticks.map((t) => (
                <div
                  key={t}
                  className="absolute inset-x-0 border-t border-border-subtle"
                  style={{ top: `${y(t)}%` }}
                />
              ))}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 size-full overflow-visible"
              >
                <polyline
                  points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")}
                  fill="none"
                  className="stroke-data-1"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              {marked.map((i) => (
                <div
                  key={i}
                  className="absolute"
                  style={{ left: `${x(i)}%`, top: `${y(points[i]?.value ?? 0)}%` }}
                >
                  <span className="absolute size-2.5 -translate-1/2 rounded-full bg-data-1 ring-2 ring-background" />
                  <span
                    className={cn(
                      "absolute -translate-x-1/2 text-[13px] font-semibold whitespace-nowrap text-ink",
                      i === last ? "bottom-2.5" : "top-2.5",
                    )}
                  >
                    {points[i]?.text}
                  </span>
                </div>
              ))}
              <div className="absolute inset-0 flex">
                {points.map((p) => (
                  <div key={p.label} className="group relative min-w-0 flex-1">
                    <span
                      className="absolute left-1/2 hidden size-2.5 -translate-1/2 rounded-full bg-data-1 ring-2 ring-background group-hover:block"
                      style={{ top: `${y(p.value)}%` }}
                    />
                    <span className="pointer-events-none absolute bottom-full left-1/2 z-10 hidden -translate-x-1/2 rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-white shadow-md group-hover:block">
                      {p.label}: {p.text}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div />
            <div className="mt-3 flex text-xs text-muted">
              {points.map((p, i) => (
                <span
                  key={p.label}
                  className={cn(
                    "flex min-w-0 flex-1 justify-center whitespace-nowrap",
                    // Every other date on a phone, always with the last.
                    (last - i) % 2 === 1 && "max-sm:invisible",
                  )}
                >
                  {p.label}
                </span>
              ))}
            </div>
          </div>
          <table className="sr-only">
            <caption>{title}</caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">{unit}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.label}>
                  <th scope="row">{p.label}</th>
                  <td>{p.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Panel>
  );
}

export type ComingEvent = { id: string; day: string; month: string; title: string; detail: string };

/** The next dates in the calendar, each with its day in a small tile. */
export function ComingUp({
  id,
  title = "Coming up",
  events,
  empty = "Nothing in the calendar yet.",
  link,
  className,
}: {
  id: string;
  title?: string;
  events: ComingEvent[];
  empty?: string;
  link?: { href: string; label: string };
  className?: string;
}) {
  return (
    <Panel id={id} title={title} link={link} className={className}>
      {events.length === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {events.map((e) => (
            <li key={e.id} className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex size-12 shrink-0 flex-col items-center justify-center rounded-lg bg-tint leading-none text-primary-dark"
              >
                <span className="font-display text-lg leading-tight font-bold">{e.day}</span>
                <span className="text-xs font-semibold">{e.month}</span>
              </span>
              <div className="flex min-w-0 flex-col">
                <span className="font-semibold text-ink">{e.title}</span>
                <span className="text-sm text-muted">{e.detail}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
