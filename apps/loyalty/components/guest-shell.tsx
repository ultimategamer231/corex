"use client";

import { CorexMark } from "@corex/ui/brand";
import { cn } from "@corex/ui/lib/utils";
import { SkipLink } from "@corex/ui/shell";
import { ArrowLeft, Stamp } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type * as React from "react";

/** The guest's places after the card itself, in order. */
export type GuestPlace = { href: string; label: string; icon: React.ReactNode };

/** The guest's pages: the business's name on top, and up to four places at the bottom. */
export function GuestShell({
  orgName,
  corexBrand,
  nav,
  banner,
  children,
}: {
  orgName: string;
  corexBrand: boolean;
  /** Null before the guest has a card. */
  nav: GuestPlace[] | null;
  banner?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const items = nav ? [{ href: "/me", label: "My card", icon: <Stamp /> }, ...nav] : [];
  const inside = nav !== null && pathname !== "/me";
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <SkipLink />
      {banner}
      <header className="border-b border-border-subtle bg-background">
        <div className="mx-auto flex min-h-16 w-full max-w-lg items-center gap-3 px-4">
          {inside ? (
            <Link
              href="/me"
              aria-label="Back to my card"
              className="-ml-2.5 inline-flex size-11 items-center justify-center rounded-lg text-ink hover:bg-surface-muted"
            >
              <ArrowLeft aria-hidden="true" className="size-[22px]" />
            </Link>
          ) : corexBrand ? (
            <CorexMark className="size-9" />
          ) : (
            <span
              aria-hidden="true"
              className="inline-flex size-9 items-center justify-center rounded-lg bg-primary font-display font-bold text-white"
            >
              {orgName.charAt(0)}
            </span>
          )}
          <p className="min-w-0 flex-1 font-display text-[17px] leading-tight font-bold">
            {orgName}
          </p>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          "mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-4 pt-5 outline-none",
          items.length > 1 ? "pb-[calc(6rem+env(safe-area-inset-bottom))]" : "pb-8",
        )}
      >
        {children}
      </main>
      {items.length > 1 ? (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)]"
        >
          <ul className="mx-auto flex w-full max-w-lg">
            {items.map((item) => {
              const active = pathname === item.href;
              return (
                <li key={item.href} className="flex flex-1">
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-16 flex-1 flex-col items-center justify-center gap-1 px-1 text-[13px] font-semibold [&_svg]:size-[22px]",
                      active ? "text-primary" : "text-muted hover:text-ink",
                    )}
                  >
                    <span aria-hidden="true">{item.icon}</span>
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}
