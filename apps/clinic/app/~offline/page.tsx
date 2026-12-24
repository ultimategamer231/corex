import { CorexMark } from "@corex/ui/brand";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Offline" };

/** Shown by the service worker for pages that are not on the device (SPEC.md 10.2). */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-4 py-10">
      <CorexMark className="size-12" />
      <h1 className="font-display text-3xl font-bold">You are offline</h1>
      <p className="text-[17px] text-ink-soft">
        This page needs a connection. You can still register a patient and write down vital signs:
        they are kept on this device and sent when the connection is back.
      </p>
      <p className="flex flex-wrap gap-x-6">
        {[
          ["/queue", "Front desk"],
          ["/patients/new", "Register a patient"],
          ["/", "Try again"],
        ].map(([href, label]) => (
          <a
            key={href}
            href={href}
            className="inline-flex min-h-11 items-center font-semibold text-primary underline"
          >
            {label}
          </a>
        ))}
      </p>
    </main>
  );
}
