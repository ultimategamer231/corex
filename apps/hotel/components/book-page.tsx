import { CorexMark } from "@corex/ui/brand";
import { cn } from "@corex/ui/lib/utils";
import { SkipLink } from "@corex/ui/shell";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { demoInstance } from "@/lib/demo";

const STEPS = 3;

/** One page of the booking: the hotel's name, how far the guest is, and one question. */
export function BookPage({
  hotel,
  step,
  back,
  title,
  lead,
  children,
}: {
  hotel: string;
  /** 1 to 3 while booking. */
  step?: number;
  back?: { href: string; label: string };
  title: string;
  lead?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <SkipLink />
      <header className="bg-primary-dark text-white">
        <div className="mx-auto flex w-full max-w-lg flex-col gap-3 px-4 py-4">
          <div className="flex min-h-11 items-center gap-3">
            {back ? (
              <Link
                href={back.href}
                aria-label={back.label}
                className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-white/10 focus-visible:outline-ring-on-dark"
              >
                <ArrowLeft aria-hidden="true" className="size-[22px]" />
              </Link>
            ) : demoInstance() ? (
              <CorexMark className="size-10" />
            ) : null}
            <p className="min-w-0 font-display text-[19px] leading-tight font-bold">{hotel}</p>
          </div>
          {step ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-on-dark">
                Step {step} of {STEPS}
              </p>
              <div aria-hidden="true" className="flex gap-1.5">
                {Array.from({ length: STEPS }, (_, i) => (
                  <span
                    key={i}
                    className={cn(
                      "h-1.5 flex-1 rounded-full",
                      i < step ? "bg-accent" : "bg-white/25",
                    )}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 pt-6 outline-none"
      >
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-[28px] leading-tight font-bold tracking-[-0.02em]">
            {title}
          </h1>
          {lead ? <p className="text-ink-soft">{lead}</p> : null}
        </div>
        {children}
      </main>
    </>
  );
}

/** The bottom of a step: one large button that stays in reach. */
export function BookFooter({ children }: { children: React.ReactNode }) {
  return (
    <div className="sticky bottom-0 -mx-4 mt-auto border-t border-border bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:rounded-t-xl sm:border-x [&>*]:w-full">
      {children}
    </div>
  );
}

const telephone = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** A number to call. Plain text in the demo: a made-up number can be somebody's real one. */
export function PhoneLink({ phone, className }: { phone: string; className?: string }) {
  if (demoInstance()) return <span className={cn("font-bold", className)}>{phone}</span>;
  return (
    <a
      href={telephone(phone)}
      className={cn(
        "inline-flex min-h-11 items-center font-bold text-primary underline",
        className,
      )}
    >
      {phone}
    </a>
  );
}

/** Shown when nothing can be booked here: switched off, full, or too many people. */
export function CallUs({ phone, children }: { phone: string | null; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-background p-5">
      <p>{children}</p>
      {phone ? (
        <p>
          Call us: <PhoneLink phone={phone} />
        </p>
      ) : null}
    </div>
  );
}
