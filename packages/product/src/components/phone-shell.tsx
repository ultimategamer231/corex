"use client";

import { CorexMark } from "@corex/ui/brand";
import { cn } from "@corex/ui/lib/utils";
import { SkipLink } from "@corex/ui/shell";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type * as React from "react";

export type PhonePlace = { href: string; label: string; icon: React.ReactNode };

/**
 * Pages for people without a sign-in, made for their phone: the business's name on top and
 * up to five places at the bottom. The first place is their own page.
 */
export function PhoneShell({
  orgName,
  corexBrand,
  places,
  back,
  wide = [],
  corner,
  banner,
  children,
}: {
  orgName: string;
  corexBrand: boolean;
  /** Empty before the person has a page. */
  places: PhonePlace[];
  /** Words of the arrow to the first place, shown on every other page. */
  back?: string;
  /** Places that use the whole width of a computer. */
  wide?: string[];
  /** Right of the name. */
  corner?: React.ReactNode;
  banner?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const home = places[0]?.href;
  const width = wide.includes(pathname) ? "max-w-7xl" : "max-w-lg";
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <SkipLink />
      {banner}
      <header className="border-b border-border-subtle bg-background">
        <div className={cn("mx-auto flex min-h-16 w-full items-center gap-3 px-4", width)}>
          {back && home && pathname !== home ? (
            <Link
              href={home}
              aria-label={back}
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
          {corner}
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          "mx-auto flex w-full flex-1 flex-col gap-4 px-4 pt-5 outline-none",
          width,
          places.length > 1 ? "pb-[calc(6rem+env(safe-area-inset-bottom))]" : "pb-8",
        )}
      >
        {children}
      </main>
      {places.length > 1 ? (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)]"
        >
          <ul className="mx-auto flex w-full max-w-lg">
            {places.map((item) => {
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
