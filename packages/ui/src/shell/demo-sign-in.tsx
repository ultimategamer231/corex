import { ArrowLeft } from "lucide-react";
import type * as React from "react";
import { CorexLogo } from "../brand";

export type DemoSignInProps = {
  /** The fictional organization this demo is set up for. */
  orgName: string;
  headline: string;
  lead: string;
  /** The website, to go back to. */
  website: { href: string; label: string };
  children: React.ReactNode;
};

/**
 * Sign-in page of a public demo: what the demo is on the left, the role cards on the
 * right. On phones the panel becomes a short band above the cards.
 */
export function DemoSignIn({ orgName, headline, lead, website, children }: DemoSignInProps) {
  return (
    <div className="grid min-h-[calc(100dvh-3.25rem)] grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,0.7fr)_minmax(0,1fr)] lg:grid-rows-1">
      <section
        aria-label="About this demo"
        className="dark-surface flex flex-col gap-6 bg-primary-dark px-5 py-6 text-white sm:px-8 lg:gap-10 lg:px-14 lg:py-14"
      >
        <CorexLogo tone="dark" />
        <div className="flex flex-col gap-2 lg:my-auto lg:gap-4">
          <p className="font-display font-semibold text-on-dark lg:text-lg">{orgName}</p>
          <p className="font-display text-[clamp(26px,3.6vw,48px)] leading-[1.06] font-extrabold tracking-[-0.03em]">
            {headline}
          </p>
          <p className="max-w-[460px] text-[15px] leading-relaxed text-on-dark lg:text-[17px]">
            {lead}
          </p>
        </div>
        <a
          href={website.href}
          className="hidden min-h-11 items-center gap-2 self-start font-semibold text-white hover:underline lg:inline-flex"
        >
          <ArrowLeft className="size-[18px]" aria-hidden="true" />
          Back to {website.label}
        </a>
      </section>
      <main
        id="main"
        tabIndex={-1}
        className="flex flex-col bg-background px-5 py-7 outline-none sm:px-8 lg:justify-center lg:px-14 lg:py-12"
      >
        <div className="mx-auto w-full max-w-[720px]">{children}</div>
      </main>
    </div>
  );
}
