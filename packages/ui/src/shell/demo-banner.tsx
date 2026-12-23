import { ArrowUpRight, FlaskConical } from "lucide-react";
import type * as React from "react";
import { cn } from "../lib/utils";

export type DemoBannerProps = {
  /** Website quote page with this product prefilled. */
  quoteUrl: string;
  /** The tour button and role switcher, once signed in. */
  children?: React.ReactNode;
};

/** Shown on every screen of a public demo (SPEC.md 11.3). */
export function DemoBanner({ quoteUrl, children }: DemoBannerProps) {
  // On phones the tour and the switcher need the room; the switcher's menu then has the link.
  const signedIn = Boolean(children);
  return (
    <aside
      aria-label="Demo notice"
      className={cn(
        "dark-surface flex items-center justify-between gap-x-4 bg-primary-darker px-3 py-1 text-sm text-white md:px-6",
        !signedIn && "flex-wrap",
      )}
    >
      <p
        className={cn(
          "inline-flex items-center gap-2 font-medium text-on-dark",
          signedIn && "sr-only md:not-sr-only md:inline-flex",
        )}
      >
        <FlaskConical className="size-4" aria-hidden="true" />
        Demo with sample data
      </p>
      <div
        className={cn(
          "flex items-center gap-1 md:gap-3",
          signedIn && "w-full justify-between md:w-auto",
        )}
      >
        {children}
        <a
          href={quoteUrl}
          className={cn(
            "inline-flex min-h-11 items-center gap-1 rounded-lg px-2 font-semibold text-white hover:underline",
            signedIn && "hidden md:inline-flex",
          )}
        >
          Get this system
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </a>
      </div>
    </aside>
  );
}
