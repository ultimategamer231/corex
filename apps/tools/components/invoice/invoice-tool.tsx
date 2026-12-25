"use client";

import { Button } from "@corex/ui/components/button";
import { useCallback, useEffect, useState } from "react";
import { PagePreview } from "@/components/page-preview";
import { invoiceLooks } from "@/content/invoices";
import { useAccount } from "@/lib/account";
import { useWide } from "@/lib/device";
import { loadFonts } from "@/lib/draw/fonts";
import { useDrawing } from "@/lib/draw/use-drawing";
import { isUntouched, type Paper, type PaperKind } from "@/lib/invoice/draft";
import { troublesOf } from "@/lib/invoice/troubles";
import { usePaperDraw } from "@/lib/invoice/use-paper-draw";
import { useWork, type Work } from "@/lib/invoice/use-work";
import { useStep } from "@/lib/use-step";
import { useWarm } from "@/lib/warm";
import { InvoiceForm } from "./invoice-form";
import {
  editText,
  joinPage,
  PaperColor,
  PaperJoin,
  PaperReady,
  type PaperStep,
} from "./paper-ready";
import { PapersList } from "./papers-list";
import { ReceiptForm } from "./receipt-form";

const steps = [
  "start",
  "list",
  "invoice",
  "invoice-ready",
  "invoice-look",
  "invoice-join",
  "invoice-after",
  "receipt",
  "receipt-ready",
  "receipt-look",
  "receipt-join",
  "receipt-after",
] as const;
type Step = (typeof steps)[number];

/** Next to the form on a computer: the page as it is right now. */
function Beside({ paper, work, onLook }: { paper: Paper; work: Work; onLook: () => void }) {
  const line = !useAccount();
  const { draw } = usePaperDraw(paper, work.logo, line);
  const { drawing, problem, again } = useDrawing(draw);
  const [first, ...others] = drawing?.pages ?? [];
  const { style } = paper;
  return (
    <>
      <div className="overflow-hidden bg-white shadow-[0_20px_44px_-22px_rgb(5_47_45/0.55)] ring-1 ring-border">
        {first ? (
          <PagePreview page={first} label={`Your ${paper.kind}`} />
        ) : (
          <div className="aspect-[210/297]" />
        )}
      </div>
      {problem ? (
        <div role="alert" className="mt-3">
          <p className="font-semibold">{problem}</p>
          <Button variant="outline" className="mt-3" onClick={again}>
            Try again
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-center text-sm text-muted">
          {others.length
            ? `Page 1 of ${others.length + 1}. This is exactly what you download.`
            : "This is exactly what you download."}
        </p>
      )}
      <div className="mt-5 grid gap-5">
        <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-background px-4 py-3">
          <p className="min-w-0">
            <span className="block text-sm text-muted">Look</span>
            <span className="block font-semibold">{invoiceLooks[style.look].name}</span>
          </p>
          <Button variant="outline" onClick={onLook}>
            Choose a look
          </Button>
        </div>
        <PaperColor style={style} onChange={(style) => work.change(paper, { ...paper, style })} />
      </div>
    </>
  );
}

export function InvoiceTool() {
  const work = useWork();
  const { ready, papers } = work;
  const [step, go] = useStep<Step>(steps);
  const person = useAccount();
  const wide = useWide();
  useWarm(() => [
    loadFonts([
      "display-800",
      "sans-400",
      "sans-600",
      "sans-700",
      "serif-400",
      "serif-700",
      // Letters that only some languages use, such as ɛ in Kpɛlɛ.
      "sans-400-more",
      "sans-600-more",
      "sans-700-more",
    ]),
    editText(),
    joinPage(),
  ]);

  // Who has documents starts at the list, and a new person at the form. It stays so until
  // they leave: the first finished invoice must not change where "Back" leads.
  const [start, setStart] = useState<"list" | "invoice" | null>(null);
  if (ready && start === null) setStart(papers.length ? "list" : "invoice");
  const at: Step = step === "start" ? (start ?? "invoice") : step;
  const kind: PaperKind = at.startsWith("receipt") ? "receipt" : "invoice";
  const part = at.split("-")[1] as PaperStep | undefined;
  const paper: Paper = kind === "invoice" ? work.invoice : work.receipt;

  // The address of a later step does not lead past an empty form, for example after
  // "Clear everything".
  const early = ready && part !== undefined && part !== "look" && isUntouched(paper);
  const joining = early && part === "join" && !person;
  useEffect(() => {
    if (early && !joining) go(kind, true);
  }, [early, joining, go, kind]);

  const goPart = useCallback(
    (next: PaperStep, replace?: boolean) => go(`${kind}-${next}`, replace),
    [go, kind],
  );
  const finish = (paper: Paper) => {
    work.keep(paper);
    go(`${paper.kind}-ready`);
  };
  const startNew = (kind: PaperKind) => {
    work.startNew(kind);
    go(kind);
  };
  const toList = () => go("list");
  const open = (paper: Paper) => {
    const opened = work.open(paper);
    // Something is missing on it: the form says what.
    go(troublesOf(opened).boxes.size ? paper.kind : `${paper.kind}-ready`);
  };

  if (ready && at === "list")
    return (
      <PapersList
        papers={papers}
        begun={[work.invoice, work.receipt].filter(
          (paper) => !isUntouched(paper) && !work.isFinished(paper),
        )}
        onNew={startNew}
        onOpen={open}
        onGoOn={(kind) => go(kind)}
        onReceipt={(paper) => {
          work.makeReceipt(paper);
          go("receipt");
        }}
        onCopy={(paper) => {
          work.copy(paper);
          go("invoice");
        }}
        onRemove={(paper) => work.remove(paper)}
      />
    );

  if (joining) return <PaperJoin onDone={() => go(kind, true)} onBack={() => go(kind, true)} />;

  if (ready && part && !early)
    return (
      <PaperReady
        // Another document starts with its own open box and its own file.
        key={`${kind} ${paper.id}`}
        paper={paper}
        papers={papers}
        logo={work.logo}
        isFinished={work.isFinished(paper)}
        keep={work.keep}
        step={part}
        go={goPart}
        change={(next) => work.change(paper, next)}
        onForm={() => go(kind)}
        onList={toList}
        onNew={() => startNew(kind)}
        onReceipt={
          paper.kind === "invoice"
            ? () => {
                work.makeReceipt(work.keep(paper) as typeof paper);
                go("receipt");
              }
            : null
        }
      />
    );

  const beside =
    wide && ready ? (
      <Beside paper={paper} work={work} onLook={() => go(`${kind}-look`)} />
    ) : (
      <div className="aspect-[210/297] bg-white ring-1 ring-border" />
    );
  const common = {
    papers,
    ready,
    logo: work.logo,
    onLogo: work.setLogo,
    change: (next: Paper) => work.change(paper, next),
    onNext: () => finish(paper),
    onList: papers.length ? toList : null,
    preview: beside,
  };
  // A new form once the saved work is here, so that its open parts fit what is saved.
  const key = `${kind} ${ready} ${paper.id}`;
  return kind === "invoice" ? (
    <InvoiceForm key={key} paper={work.invoice} {...common} />
  ) : (
    <ReceiptForm key={key} paper={work.receipt} {...common} />
  );
}
