import { cn } from "@corex/ui/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { numbersFor, PAGE_ROWS } from "@/lib/pages";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.lists;
const KEY =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-sm font-semibold transition-colors duration-150";

/**
 * The pages under a list. Turning a page keeps the place on the screen: the old rows stay,
 * a little faded, until the new ones are there. Nothing is drawn for a single page.
 */
export function PagesView({
  show: { count },
  label,
  page,
  total,
  hrefFor,
  className,
}: {
  /** What the list is, for screen readers. */
  label: string;
  page: number;
  total: number;
  hrefFor: (page: number) => string;
  className?: string;
  show: Pick<Show, "count">;
}) {
  const pages = Math.ceil(total / PAGE_ROWS);
  if (pages <= 1) return null;
  const here = Math.min(page, pages);
  const turn = (to: number, text: string, icon: React.ReactNode, before: boolean) => {
    const inside = (
      <>
        {before ? icon : null}
        <span className="sr-only sm:not-sr-only">{text}</span>
        {before ? null : icon}
      </>
    );
    return to < 1 || to > pages ? (
      <span aria-hidden="true" className={cn(KEY, "invisible")}>
        {inside}
      </span>
    ) : (
      <Link href={hrefFor(to)} scroll={false} className={cn(KEY, "text-primary hover:bg-tint")}>
        {inside}
      </Link>
    );
  };
  return (
    <nav
      aria-label={W.pages(label)}
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 border-t border-border px-2 py-1.5 sm:px-4",
        className,
      )}
    >
      <p className="px-2 text-sm text-muted">
        {W.shown(
          count((here - 1) * PAGE_ROWS + 1),
          count(Math.min(here * PAGE_ROWS, total)),
          count(total),
        )}
      </p>
      <div className="flex items-center">
        {turn(
          here - 1,
          W.previous,
          <ChevronLeft className="size-[18px]" aria-hidden="true" />,
          true,
        )}
        <ul className="hidden items-center sm:flex">
          {numbersFor(here, pages).map((n, i) => (
            <li key={n === "gap" ? `gap-${i}` : n}>
              {n === "gap" ? (
                <span className="px-1 text-muted">…</span>
              ) : (
                <Link
                  href={hrefFor(n)}
                  scroll={false}
                  aria-label={W.page(n)}
                  aria-current={n === here ? "page" : undefined}
                  className={cn(
                    KEY,
                    n === here
                      ? "bg-primary text-primary-foreground"
                      : "text-ink-soft hover:bg-tint hover:text-primary",
                  )}
                >
                  {count(n)}
                </Link>
              )}
            </li>
          ))}
        </ul>
        {turn(here + 1, W.next, <ChevronRight className="size-[18px]" aria-hidden="true" />, false)}
      </div>
    </nav>
  );
}
