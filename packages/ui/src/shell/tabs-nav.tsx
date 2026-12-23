"use client";

import Link from "next/link";
import { cn } from "../lib/utils";
import { isNavItemActive } from "./nav-utils";
import { NavCount } from "./nav-count";
import type { ShellNavItem } from "./types";

/** A short menu as a row of links under the top bar (md and up); phones keep the bottom bar. */
export function TabsNav({ items, pathname }: { items: ShellNavItem[]; pathname: string }) {
  return (
    <nav
      aria-label="Main"
      className="sticky top-16 z-20 hidden border-b border-border bg-background md:block"
    >
      <ul className="mx-auto flex max-w-6xl [scrollbar-width:none] overflow-x-auto px-5">
        {items.map((item) => {
          const active = isNavItemActive(item, pathname);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-13 items-center gap-2 border-b-[3px] px-3 text-[15px] font-semibold transition-colors duration-150 focus-visible:-outline-offset-2",
                  active
                    ? "border-accent text-primary"
                    : "border-transparent text-ink-soft hover:border-border-strong hover:text-ink",
                )}
              >
                {item.shortLabel ?? item.label}
                <NavCount waiting={item.waiting} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
