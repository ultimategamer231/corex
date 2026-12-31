import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { words } from "@/words";

const W = words.noPage;

export const metadata: Metadata = { title: W.missing };

/** An address that no page has; the pages of the program have their own, with the menu. */
export default async function NotFound() {
  await connection();
  return (
    <main className="flex min-h-dvh flex-col items-start justify-center gap-4 bg-surface px-6 sm:items-center sm:text-center">
      <h1 className="font-display text-[26px] font-bold">{W.missing}</h1>
      <p className="text-muted">{W.wrongAddress}</p>
      <Link href="/" className={buttonVariants({ variant: "primary" })}>
        {W.home}
      </Link>
    </main>
  );
}
