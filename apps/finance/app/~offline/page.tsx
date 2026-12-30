import type { Metadata } from "next";
import { LogoMark } from "@/components/logo-mark";
import { words } from "@/words";

const W = words.offlinePage;
export const metadata: Metadata = { title: W.title };

/** Shown by the service worker for pages not opened while online (SPEC.md 10.2). */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-4 py-10">
      <LogoMark className="size-12" />
      <h1 className="font-display text-3xl font-bold">{W.title}</h1>
      <p className="text-[17px] text-ink-soft">{W.about}</p>
      <p>
        <a
          href="/"
          className="inline-flex min-h-11 items-center font-semibold text-primary underline"
        >
          {W.again}
        </a>
      </p>
    </main>
  );
}
