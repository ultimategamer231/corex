"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { cn } from "../lib/utils";

export type TabLink = { href: string; label: string; active: boolean };

/**
 * Tabs that are links: each one is its own address, so the server loads only what the
 * open tab shows, and the back button works. Scrolls sideways on phones.
 */
export function TabLinks({
  label,
  tabs,
  className,
}: {
  /** What the tabs belong to, for screen readers. */
  label: string;
  tabs: TabLink[];
  className?: string;
}) {
  const list = useRef<HTMLUListElement>(null);
  const active = tabs.find((t) => t.active)?.href;
  // On phones the open tab may be past the edge.
  useEffect(() => {
    const ul = list.current;
    const tab = ul?.querySelector<HTMLElement>("[aria-current=page]")?.parentElement;
    if (ul && tab) ul.scrollLeft = tab.offsetLeft - (ul.clientWidth - tab.offsetWidth) / 2;
  }, [active]);
  return (
    <nav aria-label={label} className={cn("border-b border-border", className)}>
      <ul ref={list} className="relative -mb-px flex [scrollbar-width:none] overflow-x-auto">
        {tabs.map((t) => (
          <li key={t.href} className="shrink-0">
            <Link
              href={t.href}
              scroll={false}
              aria-current={t.active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-12 items-center border-b-[3px] px-3.5 text-[15px] font-semibold transition-colors duration-150",
                "focus-visible:-outline-offset-2",
                t.active
                  ? "border-primary text-primary"
                  : "border-transparent text-ink-soft hover:border-border-strong hover:text-ink",
              )}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
