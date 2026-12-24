"use client";

import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";
import { hub } from "@/content/hub/copy";
import { matches } from "@/lib/hub/search";

export type ListItem = {
  slug: string;
  title: string;
  line: string;
  price: string;
  /** Everything it can be found by (lib/hub/search.ts). */
  search: string;
  art: React.ReactNode;
};

export type ListGroup = { id: string; title: string; text: string; items: ListItem[] };

/** All the tools, grouped by type, with a search that works while typing. */
export function ToolList({ groups }: { groups: ListGroup[] }) {
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const copy = hub.tools;

  // The header's Search link leads here from every hub page.
  useEffect(() => {
    if (window.location.hash === "#search") input.current?.focus({ preventScroll: true });
  }, []);

  const searching = query.trim() !== "";
  const shown = groups
    .map((group) => ({ ...group, items: group.items.filter((i) => matches(i.search, query)) }))
    .filter((group) => group.items.length > 0);
  const count = shown.reduce((sum, group) => sum + group.items.length, 0);

  return (
    <>
      <div className="grid items-end gap-6 md:grid-cols-2">
        <div>
          <h2
            id="tools-title"
            className="text-[clamp(32px,4vw,52px)] leading-[1.06] font-extrabold tracking-[-0.03em]"
          >
            {copy.title}
          </h2>
          <p className="mt-3.5 text-[clamp(18px,1.6vw,21px)] leading-normal text-ink-soft">
            {copy.lead}
          </p>
        </div>
        <div id="search" className="flex scroll-mt-28 flex-col gap-2">
          <Label htmlFor="hub-search">{copy.searchLabel}</Label>
          <Input
            ref={input}
            id="hub-search"
            type="search"
            autoComplete="off"
            placeholder={copy.searchPlaceholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="min-h-14 text-lg"
          />
        </div>
      </div>
      <nav aria-label={copy.jumpLabel} className="mt-5 grid grid-cols-2 gap-2 md:hidden">
        {groups.map((group) => (
          <a
            key={group.id}
            href={`#${group.id}`}
            className="flex min-h-12 items-center justify-between rounded-lg bg-tint px-4 font-semibold text-primary-dark"
          >
            {group.title}
            <span>{group.items.length}</span>
          </a>
        ))}
      </nav>
      <p role="status" className="mt-3.5 min-h-[22px] text-[15px] text-muted">
        {searching ? copy.found(count) : ""}
      </p>
      <div className="mt-[clamp(16px,2.4vw,32px)] grid gap-[clamp(44px,5vw,72px)]">
        {shown.map((group) => (
          <section
            key={group.id}
            id={group.id}
            aria-labelledby={`${group.id}-title`}
            className="scroll-mt-24"
          >
            <div className="border-t-[3px] border-primary-dark pt-4 pb-6">
              <h3
                id={`${group.id}-title`}
                className="text-[clamp(24px,2.3vw,30px)] font-extrabold tracking-[-0.025em]"
              >
                {group.title}
              </h3>
              <p className="mt-1 text-[17px] text-ink-soft">{group.text}</p>
            </div>
            <ul
              className={cn(
                "grid gap-x-8 gap-y-7 sm:grid-cols-2 sm:gap-y-10",
                // Two tools fill the row; anything else keeps three to a row.
                (searching || group.items.length !== 2) && "lg:grid-cols-3",
              )}
            >
              {group.items.map((item) => (
                <li key={item.slug}>
                  <Link
                    href={`/hub/${item.slug}`}
                    className="hub-card group block rounded-2xl max-sm:grid max-sm:grid-cols-[112px_minmax(0,1fr)] max-sm:gap-4"
                  >
                    <div className="hub-card-art">{item.art}</div>
                    <div>
                      <div className="flex justify-between gap-4 sm:mt-4.5">
                        <h4 className="text-lg leading-snug font-bold tracking-[-0.015em] group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4 sm:text-[21px]">
                          {item.title}
                        </h4>
                        <span className="shrink-0 leading-7 font-bold text-primary">
                          {item.price}
                        </span>
                      </div>
                      <p className="mt-1 text-[15px] leading-normal text-ink-soft sm:mt-1.5 sm:text-base sm:leading-relaxed">
                        {item.line}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {count === 0 ? (
        <div className="flex flex-col items-start gap-4 py-6">
          <p className="text-lg">{copy.none}</p>
          <Button
            variant="outline"
            size="lg"
            onClick={() => {
              setQuery("");
              input.current?.focus();
            }}
          >
            {copy.reset}
          </Button>
        </div>
      ) : null}
    </>
  );
}
