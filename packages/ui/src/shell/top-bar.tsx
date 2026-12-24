import Image from "next/image";
import type * as React from "react";
import { CorexLogo, CorexMark } from "../brand";
import { initials } from "./nav-utils";
import type { ShellOrg } from "./types";

type TopBarProps = {
  org: ShellOrg;
  /** A control beside the name, from md up, for example a choice of branch. */
  beside?: React.ReactNode;
  /** Right-hand content: status badge, user menu. */
  children?: React.ReactNode;
};

/** Top bar with the organization's name and logo (both from settings, CORE-01). */
export function TopBar({ org, beside, children }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border-subtle bg-background px-4 md:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        {org.corexBrand ? (
          <>
            {/* On phones only the mark, so the organization's name has room. */}
            <CorexMark className="size-8 md:hidden" />
            <CorexLogo tagline={false} className="hidden shrink-0 md:inline-flex [&_svg]:size-8" />
            <span aria-hidden="true" className="hidden h-7 w-px shrink-0 bg-border md:block" />
          </>
        ) : org.logoUrl ? (
          <Image
            src={org.logoUrl}
            alt=""
            width={32}
            height={32}
            unoptimized
            className="size-8 shrink-0 rounded-md object-contain"
          />
        ) : (
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-bold text-white"
          >
            {initials(org.name).charAt(0)}
          </span>
        )}
        <p className="line-clamp-3 font-display text-[13px] leading-[1.2] font-bold text-ink md:line-clamp-1 md:text-base">
          {org.name}
        </p>
        {beside ? <div className="hidden shrink-0 md:block">{beside}</div> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 md:gap-4">{children}</div>
    </header>
  );
}
