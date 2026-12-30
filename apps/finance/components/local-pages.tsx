"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { PAGE_ROWS } from "@/lib/pages";
import { words } from "@/words";

const KEY =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 text-sm font-semibold text-primary transition-colors hover:bg-tint disabled:invisible";

/** Ten rows at a time of a list that is in the browser already, for forms (FIN-94). */
export function useLocalPages(count: number) {
  const [asked, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(count / PAGE_ROWS));
  const page = Math.min(asked, pages);
  return { page, pages, first: (page - 1) * PAGE_ROWS, setPage };
}

export function LocalPages({
  label,
  page,
  pages,
  setPage,
}: { label: string } & Omit<ReturnType<typeof useLocalPages>, "first">) {
  if (pages === 1) return null;
  return (
    <nav aria-label={words.lists.pages(label)} className="flex items-center gap-1">
      <button
        type="button"
        className={KEY}
        disabled={page === 1}
        aria-label={words.lists.previous}
        onClick={() => setPage(page - 1)}
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </button>
      <span role="status" className="text-sm text-ink-soft tabular-nums">
        {words.lists.pageOf(page, pages)}
      </span>
      <button
        type="button"
        className={KEY}
        disabled={page === pages}
        aria-label={words.lists.next}
        onClick={() => setPage(page + 1)}
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </nav>
  );
}
