"use client";

import { isNavItemActive } from "@corex/ui/shell";
import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";
import { useEffect, useRef } from "react";
import type { MenuPage } from "@/lib/shell";

/** What waits on a page: a number, and for screen readers what it counts. */
function Count({ waiting }: { waiting: NonNullable<MenuPage["waiting"]> }) {
  return (
    <span
      className={cn(
        "min-w-6 rounded-xl px-[7px] py-0.5 text-center text-[13px] font-semibold",
        waiting.wrong ? "bg-danger-subtle text-danger" : "bg-menu-count text-primary",
      )}
    >
      {waiting.count}
      <span className="sr-only"> {waiting.label}</span>
    </span>
  );
}

/** One page in the menu: a binder tab at the side, a tinted row in the phone's sheet. */
export function MenuLink({
  page,
  pathname,
  folded = false,
  sheet = false,
  onOpen,
}: {
  page: MenuPage;
  pathname: string;
  folded?: boolean;
  sheet?: boolean;
  onOpen?: () => void;
}) {
  const active = isNavItemActive({ href: page.href }, pathname);
  const link = useRef<HTMLAnchorElement>(null);
  // On a low screen the open page can be outside the part of the menu that shows.
  useEffect(() => {
    const menu = link.current?.closest("nav");
    if (!active || sheet || !menu) return;
    // Also when the menu gets lower: the line of the demo above it comes a moment later.
    const size = new ResizeObserver(() => link.current?.scrollIntoView({ block: "nearest" }));
    size.observe(menu);
    return () => size.disconnect();
  }, [active, sheet]);
  return (
    <Link
      ref={link}
      href={page.href}
      aria-current={active ? "page" : undefined}
      title={folded ? page.label : undefined}
      onClick={onOpen}
      className={cn(
        "relative flex min-h-11 scroll-my-4 items-center gap-3 text-[15px] [&_svg]:size-[21px] [&_svg]:shrink-0 [&_svg]:stroke-[1.8]",
        sheet ? "rounded-[10px] px-3.5" : "rounded-l-[11px]",
        !sheet && (folded ? "px-3" : "px-3.5"),
        active ? "font-semibold text-primary" : "text-menu-text font-medium",
        active
          ? sheet
            ? "bg-tint"
            : "menu-tab"
          : "transition-colors duration-150 hover:text-primary focus-visible:z-10",
      )}
    >
      <span aria-hidden="true" className="relative">
        {page.icon}
        {folded && page.waiting ? (
          <span
            className={cn(
              "border-menu absolute -top-1 -right-1 size-2.5 rounded-full border-2",
              page.waiting.wrong ? "bg-danger-edge" : "bg-primary",
            )}
          />
        ) : null}
      </span>
      <span className={cn("min-w-0 flex-1", folded && "sr-only")}>{page.label}</span>
      {page.waiting && !folded ? <Count waiting={page.waiting} /> : null}
    </Link>
  );
}
