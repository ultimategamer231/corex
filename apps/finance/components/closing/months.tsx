import { cn } from "@corex/ui/lib/utils";
import { Lock, LockOpen, Minus } from "lucide-react";
import Link from "next/link";
import { type MonthName, monthHref } from "@/lib/closing";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.closing;

/** The twelve months of a business year, each with a sign and a word for what it is. */
export function Months({
  months,
  show,
}: {
  months: { month: string; state: MonthName }[];
  show: Show;
}) {
  return (
    <ol className="grid grid-cols-3 gap-px overflow-hidden rounded-b-xl border-t border-border bg-border sm:grid-cols-6 xl:grid-cols-12">
      {months.map(({ month, state }) => {
        const opens = state !== "before" && state !== "later";
        const Icon = state === "closed" ? Lock : opens ? LockOpen : Minus;
        const strong = state === "ready" || state === "opened";
        const inside = (
          <>
            <span className="font-semibold">
              {show.shortMonth(month)} <span className="sr-only">{month.slice(0, 4)}: </span>
            </span>
            <Icon
              className={cn("size-[18px]", strong ? "text-primary" : "text-muted")}
              aria-hidden="true"
            />
            <span
              className={cn("text-[13px] leading-tight", strong ? "font-semibold" : "text-muted")}
            >
              {W.states[state]}
            </span>
          </>
        );
        const look = cn(
          "flex h-full min-h-24 flex-col items-center gap-1.5 px-1 py-4 text-center",
          strong ? "bg-tint" : "bg-background",
        );
        return (
          <li key={month}>
            {opens ? (
              <Link
                href={monthHref(month)}
                className={cn(look, "-outline-offset-2 transition-colors hover:bg-tint")}
              >
                {inside}
              </Link>
            ) : (
              <div className={look}>{inside}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
