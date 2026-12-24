import type * as React from "react";
import { cn } from "@corex/ui/lib/utils";
import type { Paper } from "@/lib/certificates";

/** A certificate on the screen, as the PDF prints it. On a phone it is as tall as its words. */
export function CertificatePaper({
  church,
  paper,
  number,
  code,
}: {
  church: string;
  paper: Paper;
  number: string;
  /** The QR code, once there is a number. */
  code?: React.ReactNode;
}) {
  const [first, second] = paper.signatures;
  return (
    <section
      aria-label="The certificate"
      className="border border-border bg-background p-3 shadow-preview sm:p-4"
    >
      <div className="flex flex-col items-center border-2 border-primary px-4 py-8 text-center sm:px-10 xl:aspect-[1.45]">
        <p className="font-display text-lg font-bold text-primary xl:text-xl">{church}</p>
        <h2 className="mt-3 font-display text-3xl font-extrabold text-balance xl:text-4xl">
          {paper.title}
        </h2>
        <p className="mt-5 text-ink-soft">This certifies that</p>
        <p
          className={cn(
            "mt-3 max-w-full font-display leading-tight font-extrabold break-words text-primary-dark",
            paper.name.length < 26 ? "text-4xl xl:text-5xl" : "text-2xl xl:text-3xl",
          )}
        >
          {paper.name || <span className="text-muted">Name</span>}
        </p>
        <p className="mt-4 max-w-[34rem] leading-relaxed text-pretty text-ink-soft">
          {paper.sentence}
        </p>
        <div className="mt-auto grid w-full grid-cols-2 items-end gap-x-6 gap-y-6 pt-10 sm:grid-cols-[1fr_auto_1fr]">
          <Signature {...first} />
          <div className="flex flex-col items-center gap-1 max-sm:order-last max-sm:col-span-2">
            {code}
            <p className="text-sm text-muted">{number}</p>
          </div>
          {second ? <Signature {...second} /> : <span />}
        </div>
      </div>
    </section>
  );
}

function Signature({ name, detail }: { name?: string; detail?: string }) {
  return (
    <div className="border-t border-ink pt-2">
      <p className="min-h-6 font-semibold">{name}</p>
      <p className="text-sm text-muted">{detail}</p>
    </div>
  );
}
