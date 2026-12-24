import { buttonVariants } from "@corex/ui/components/button";
import { BadgeCheck, CircleX, FileDown } from "lucide-react";
import type { Metadata } from "next";
import { certificateByCode } from "@/lib/certificate-check";
import { kindOf, KINDS, paper } from "@/lib/certificates";

export const metadata: Metadata = {
  title: "Certificate",
  robots: { index: false, follow: false },
};

/** Where the QR code on a certificate leads: is this paper real, and what does it say? */
export default async function CheckPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const c = await certificateByCode(code);
  const real = c?.status === "signed";
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 py-10 text-center"
    >
      <span
        className={`inline-flex size-16 items-center justify-center rounded-2xl ${real ? "bg-tint text-primary-dark" : "bg-danger-subtle text-danger"}`}
      >
        {real ? (
          <BadgeCheck aria-hidden="true" className="size-8" />
        ) : (
          <CircleX aria-hidden="true" className="size-8" />
        )}
      </span>
      {c && real ? (
        <>
          <h1 className="font-display text-2xl font-extrabold">This certificate is real</h1>
          <p className="text-[17px] text-ink-soft">
            {KINDS[kindOf(c.kind)].title} {c.number}, from {c.church}.
          </p>
          <p className="w-full rounded-xl bg-surface p-5 text-[17px] break-words">
            <strong className="mb-1 block text-xl">{paper(c).name}</strong>
            {paper(c).sentence}
          </p>
          <p className="text-[15px] text-muted">The name on the paper must be the same as here.</p>
          <a
            href={`/certificate/${c.code}/pdf`}
            className={buttonVariants({ variant: "secondary" })}
          >
            <FileDown aria-hidden="true" />
            Open the certificate
          </a>
        </>
      ) : c ? (
        <>
          <h1 className="font-display text-2xl font-extrabold">This certificate is not valid</h1>
          <p className="text-[17px] text-ink-soft">
            {c.church} cancelled {c.number}. Please ask the church office for the right one.
          </p>
        </>
      ) : (
        <>
          <h1 className="font-display text-2xl font-extrabold">No certificate found</h1>
          <p className="text-[17px] text-ink-soft">
            Nothing is recorded with this code. Scan it again, or ask the church office.
          </p>
        </>
      )}
    </main>
  );
}
