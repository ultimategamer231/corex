import { buttonVariants } from "@corex/ui/components/button";
import { QrCode } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { codeFrom } from "@/lib/cards";

export const metadata: Metadata = {
  title: "Member card",
  robots: { index: false, follow: false },
};

/**
 * Where a card's QR code leads when a phone's own camera reads it. The same words for every
 * code, right or wrong: a card opens nothing by itself (CHU-15).
 */
export default async function CardPage({ params }: { params: Promise<{ code: string }> }) {
  const code = codeFrom((await params).code);
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center"
    >
      <span className="inline-flex size-16 items-center justify-center rounded-2xl bg-tint text-primary-dark">
        <QrCode aria-hidden="true" className="size-8" />
      </span>
      <h1 className="font-display text-2xl font-extrabold">This is a member card</h1>
      <p className="text-[17px] text-ink-soft">
        Show it to the usher at the door. It is used to check in, and shows nothing about its owner.
      </p>
      {code ? (
        <Link
          href={`/door?card=${code}`}
          prefetch={false}
          className={buttonVariants({ variant: "secondary" })}
        >
          I am an usher
        </Link>
      ) : null}
    </main>
  );
}
