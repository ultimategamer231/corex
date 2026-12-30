import { requireNotClosed } from "@corex/product/subscription";
import { buttonVariants } from "@corex/ui/components/button";
import { FileText } from "lucide-react";
import type { Metadata } from "next";
import { CARD } from "@/components/card";
import { PaidForm, Seen } from "@/components/selling/guest";
import { PaperSheet } from "@/components/selling/paper-sheet";
import { loadPaper } from "@/lib/documents";
import { linkedDocument } from "@/lib/guest-link";
import { words } from "@/words";

const W = words.guest;
type Props = { params: Promise<{ token: string }> };

// The preview of the link in a chat says only this, never a name or an amount.
export const metadata: Metadata = {
  title: { absolute: W.title },
  description: W.about,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  manifest: null,
};

/** One document for the customer it was sent to, without an account. */
export default async function LinkPage({ params }: Props) {
  await requireNotClosed();
  const { token } = await params;
  const doc = await linkedDocument(token);
  if (!doc)
    return (
      <main className="grid min-h-dvh place-items-center bg-surface p-4">
        <div className={`${CARD} max-w-md p-6 text-center sm:p-8`}>
          <h1 className="font-display text-[22px] font-bold">{W.goneTitle}</h1>
          <p className="mt-2 text-muted">{W.goneAbout}</p>
        </div>
      </main>
    );
  const paper = await loadPaper(doc);
  const waits = doc.kind === "invoice" && doc.open > 0 && doc.status !== "void";
  return (
    <main className="min-h-dvh bg-surface px-3 py-5 sm:px-6 sm:py-8">
      <Seen token={token} />
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        <div className="flex justify-end">
          <a href={`/d/${token}/pdf`} className={buttonVariants({ variant: "secondary" })}>
            <FileText aria-hidden="true" />
            {W.download}
          </a>
        </div>
        <PaperSheet paper={paper} level={1} />
        {waits ? <PaidForm token={token} business={doc.paper.seller.name} /> : null}
      </div>
    </main>
  );
}
