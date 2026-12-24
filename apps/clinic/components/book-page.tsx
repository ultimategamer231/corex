import { CorexMark } from "@corex/ui/brand";
import { cn } from "@corex/ui/lib/utils";
import { SkipLink } from "@corex/ui/shell";
import { ArrowLeft, Siren } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { demoInstance } from "@/lib/demo";
import type { OnlineWelcome } from "@/lib/online";

const STEPS = 3;

/** One page of online booking: the center's name, how far the patient is, and one question. */
export function BookPage({
  center,
  step,
  back,
  title,
  lead,
  children,
}: {
  center: OnlineWelcome;
  /** 1 to 3 while booking. */
  step?: number;
  back?: { href: string; label: string };
  title: React.ReactNode;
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
            <p className="min-w-0 font-display text-[19px] leading-tight font-bold">
              {center.org_name}
            </p>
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
        className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 pt-6 pb-10 outline-none"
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
    <div className="sticky bottom-0 -mx-4 mt-auto border-t border-border bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] [&>*]:w-full">
      {children}
    </div>
  );
}

export function PhoneLink({ phone, className }: { phone: string; className?: string }) {
  return (
    <a
      href={`tel:${phone.replace(/[^\d+]/g, "")}`}
      className={cn("inline-flex min-h-11 items-center font-bold underline", className)}
    >
      {phone}
    </a>
  );
}

/** Nobody should wait for an appointment with an emergency. */
export function EmergencyNote({ phone }: { phone: string | null }) {
  return (
    <div className="flex items-start gap-3 rounded-xl bg-danger-subtle px-4 py-3 text-danger">
      <Siren aria-hidden="true" className="mt-0.5 size-[22px] shrink-0" />
      <div>
        <p>
          <strong>Emergency?</strong> Do not book. Come now{phone ? " or call:" : "."}
        </p>
        {phone ? <PhoneLink phone={phone} /> : null}
      </div>
    </div>
  );
}

/** Shown when nothing can be booked: switched off, not set up, or no free time. */
export function CallUs({ phone, children }: { phone: string | null; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-background p-5">
      <p>{children}</p>
      {phone ? (
        <p>
          Call us: <PhoneLink phone={phone} className="text-primary" />
        </p>
      ) : (
        <p>Please come to the center or call us.</p>
      )}
    </div>
  );
}
