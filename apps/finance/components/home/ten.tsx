"use client";

import type * as React from "react";
import { LocalPages, useLocalPages } from "@/components/local-pages";
import { PAGE_ROWS } from "@/lib/pages";

/** A list that is on the page already, ten at a time (FIN-94). */
export function Ten({ label, items }: { label: string; items: React.ReactNode[] }) {
  const { first, ...at } = useLocalPages(items.length);
  return (
    <>
      <ul className="divide-y divide-border">{items.slice(first, first + PAGE_ROWS)}</ul>
      {at.pages > 1 ? (
        <div className="flex justify-end border-t border-border px-2 py-1.5 sm:px-4">
          <LocalPages label={label} {...at} />
        </div>
      ) : null}
    </>
  );
}
