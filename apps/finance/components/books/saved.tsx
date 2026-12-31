"use client";

import { Button } from "@corex/ui/components/button";
import { Alert } from "@corex/ui/components/alert";
import { Download, Share2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PaperSheet } from "@/components/selling/paper-sheet";
import { Working } from "@/components/spinner";
import type { Waiting } from "@/lib/books/device";
import type { Lists } from "@/lib/books/lists";
import { paperPdf } from "@/lib/books/paper-pdf";
import { fileName, paperFor } from "@/lib/paper";
import { words } from "@/words";

const W = words.device;
const NEXT = {
  invoice: "/invoices/new",
  quote: "/invoices/quotes/new",
  payment: "/invoices/pay",
  bill: "/bills/new",
  contact: "/counterparties/new",
  count: "/accounts",
  money: "/transactions/new",
  hours: "/hours/new",
  stock_count: "/stock/counts/new",
};

/** What was just written down. A quote or invoice can go to the customer at once. */
export function SavedWork({ work, lists }: { work: Waiting; lists: Lists }) {
  const { doc, kind, about } = work;
  const next =
    kind === "money"
      ? `${NEXT.money}?type=${about.side === "in" ? "income" : "expense"}`
      : NEXT[kind];
  const paper = doc && about.finish ? paperFor(doc, lists.selling?.logo ?? null) : null;
  const later = kind === "invoice" && about.finish && !paper?.number;
  return (
    <section aria-label={W.desk.saved} className="flex flex-col gap-4">
      <Alert tone="success" role="status">
        {[
          paper?.number && kind === "invoice" ? W.desk.savedInvoice(paper.number) : W.desk.saved,
          later ? W.waiting.numberLater : "",
        ]
          .filter(Boolean)
          .join(" ")}
      </Alert>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {/* Without its number an invoice is not one yet. */}
        {paper && !later ? <PaperButtons paper={paper} /> : null}
        <Link
          href={next}
          className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-[3px]"
        >
          {W.desk.next}
        </Link>
      </div>
      {paper ? <PaperSheet paper={paper} /> : null}
    </section>
  );
}

function PaperButtons({ paper }: { paper: ReturnType<typeof paperFor> }) {
  const [busy, setBusy] = useState<"pdf" | "share" | null>(null);
  const [wrong, setWrong] = useState(false);
  const shares = typeof navigator.canShare === "function";
  async function make(way: "pdf" | "share") {
    if (busy) return;
    setBusy(way);
    setWrong(false);
    try {
      const file = await paperPdf(paper, fileName(paper));
      if (way === "share" && navigator.canShare({ files: [file] })) {
        // Closing the list of apps is no mistake.
        await navigator.share({ files: [file], title: file.name }).catch((e: unknown) => {
          if (!(e instanceof DOMException && e.name === "AbortError")) throw e;
        });
      } else {
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch {
      setWrong(true);
    } finally {
      setBusy(null);
    }
  }
  return (
    <>
      {shares ? (
        <Button variant="accent" aria-disabled={busy !== null} onClick={() => void make("share")}>
          {busy === "share" ? (
            <Working>{W.paper.working}</Working>
          ) : (
            <>
              <Share2 aria-hidden="true" />
              {W.paper.share}
            </>
          )}
        </Button>
      ) : null}
      <Button
        variant={shares ? "secondary" : "accent"}
        aria-disabled={busy !== null}
        onClick={() => void make("pdf")}
      >
        {busy === "pdf" ? (
          <Working>{W.paper.working}</Working>
        ) : (
          <>
            <Download aria-hidden="true" />
            {W.paper.pdf}
          </>
        )}
      </Button>
      {wrong ? (
        <p role="alert" className="font-medium text-danger">
          {W.paper.cannot}
        </p>
      ) : null}
    </>
  );
}
