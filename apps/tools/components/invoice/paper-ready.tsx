"use client";

import { Button } from "@corex/ui/components/button";
import { CircleCheck, List, Pencil, Plus, ReceiptText } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useBackupState } from "@/components/backup-panel";
import { Choice } from "@/components/choice";
import { ColorPick } from "@/components/color-pick";
import { AfterDownload, GetFile, NextStep } from "@/components/finish";
import { LookPicker } from "@/components/look-picker";
import { PagePreview } from "@/components/page-preview";
import { TextList } from "@/components/text-list";
import { Panel, ToolPage } from "@/components/tool-page";
import { readyColors } from "@/content/colors";
import {
  type InvoiceLook,
  invoiceLookList,
  invoiceLooks,
  invoiceTableList,
  invoiceTables,
} from "@/content/invoices";
import { firstName, useAccount } from "@/lib/account";
import { pageToPicture } from "@/lib/draw/canvas";
import { type Draw, prepare } from "@/lib/draw/drawing";
import type { SavedPicture } from "@/lib/draw/open-picture";
import { pagesToPdf } from "@/lib/draw/pdf";
import { useDrawing } from "@/lib/draw/use-drawing";
import { fileName } from "@/lib/files";
import { boxesOf, boxOf, putTitleBack, setBox } from "@/lib/invoice/boxes";
import { type InvoiceStyle, type Paper, personOf, titleOf } from "@/lib/invoice/draft";
import { paperColor, paperDraw, tableDraw, wantedColor } from "@/lib/invoice/looks";
import { type BoxName, troublesOf } from "@/lib/invoice/troubles";
import { usePaperDraw } from "@/lib/invoice/use-paper-draw";
import { website } from "@/lib/site";
import { type FilePlan, useMade } from "@/lib/use-made";
import type { ChangePaper } from "./form-parts";

export const editText = () => import("@/components/edit-text");
const EditText = dynamic(editText, { ssr: false });
export const joinPage = () => import("@/components/account/join").then((m) => m.Join);
const Join = dynamic(joinPage, { ssr: false });

/** So many documents without a backup are worth a word. */
const REMIND = 5;

export type PaperStep = "ready" | "look" | "join" | "after";

/** The color of the look, and the ready ones. "" stands for the color of the look. */
export function PaperColor({
  style,
  onChange,
}: {
  style: InvoiceStyle;
  onChange: (style: InvoiceStyle) => void;
}) {
  const own = invoiceLooks[style.look].color;
  const colors = readyColors.some(({ color }) => color === own)
    ? readyColors
    : [{ name: "Color of this look", color: own }, ...readyColors];
  return (
    <ColorPick
      label="Color"
      colors={colors}
      value={wantedColor(style)}
      onChange={(color) => onChange({ ...style, color: color === own ? null : color })}
      hint={
        paperColor(style) === wantedColor(style)
          ? undefined
          : "This color is too light to read, so we print it darker."
      }
    />
  );
}

const files = [
  { value: "pdf", name: "PDF" },
  { value: "picture", name: "Picture" },
] as const;
const amounts = [
  { value: "one", name: "One on a page" },
  { value: "two", name: "Two on a page" },
] as const;

export function PaperJoin({
  waiting,
  onDone,
  onBack,
}: Pick<React.ComponentProps<typeof Join>, "waiting" | "onDone" | "onBack">) {
  const [mode, setMode] = useState<"join" | "sign-in">("join");
  return (
    <Join
      mode={mode}
      onMode={setMode}
      tool="invoices"
      trail={[{ name: "Invoices and receipts", path: "/invoices" }, { name: "Free account" }]}
      waiting={waiting}
      onDone={onDone}
      onBack={onBack}
    />
  );
}

/**
 * The paper with one choice always the same. The pictures of all looks do not depend on the
 * chosen one, so a tap on another look must not draw them again: that takes time on a phone.
 */
function useWithout<K extends "look" | "table">(
  paper: Paper | null,
  part: K,
  value: InvoiceStyle[K],
) {
  const words = paper && JSON.stringify({ ...paper, style: { ...paper.style, [part]: value } });
  return useMemo(() => (words ? (JSON.parse(words) as Paper) : null), [words]);
}

/** The finished invoice or receipt: tap its texts, choose a look, download it. */
export function PaperReady({
  paper,
  logo,
  isFinished,
  keep,
  step,
  go,
  change,
  onForm,
  onList,
  onNew,
  onReceipt,
  papers,
}: {
  paper: Paper;
  papers: Paper[];
  logo: SavedPicture | null;
  /** The list has it just as it is. */
  isFinished: boolean;
  keep: (paper: Paper) => void;
  step: PaperStep;
  go: (step: PaperStep, replace?: boolean) => void;
  change: ChangePaper;
  onForm: () => void;
  onList: () => void;
  onNew: () => void;
  onReceipt: (() => void) | null;
}) {
  const { kind, style } = paper;
  const person = useAccount() ?? null;
  const saved = useMemo(() => papers.map((one) => one.saved), [papers]);
  const { fresh } = useBackupState(saved);
  const [welcomed, setWelcomed] = useState(false);
  const line = !person;
  const [file, setFile] = useState<"pdf" | "picture">("pdf");
  const [open, setOpen] = useState<{ name: BoxName; first: string } | null>(null);
  const troubles = useMemo(() => troublesOf(paper), [paper]);
  const [fault] = troubles.boxes;

  // What is right goes to the list at once, also after a change on this page (TOOL-04).
  useEffect(() => {
    if (!fault && !isFinished) keep(paper);
  }, [fault, isFinished, keep, paper]);

  const { shown, picture, draw } = usePaperDraw(paper, logo, line);
  const { drawing, problem: noDrawing, again: drawAgain } = useDrawing(draw);
  const pages = drawing?.pages ?? [];
  const many = pages.length > 1;
  const asPicture = file === "picture" && !many;

  const title = titleOf(style, kind) || (kind === "invoice" ? "Invoice" : "Receipt");
  const { number } = paper.content;
  const name = `${fileName(title, number, personOf(paper))}.${asPicture ? "png" : "pdf"}`;
  const about = `${title} ${number}`.trim();
  const author = paper.business.name.trim();
  const count = pages.length;
  const plan = useMemo<FilePlan | null>(() => {
    if (!draw || count === 0) return null;
    return {
      name,
      detail: asPicture ? "Picture, 1 page" : `A4, ${count} ${count === 1 ? "page" : "pages"}`,
      make: async () => {
        const { pages } = await prepare(draw);
        const [first] = pages;
        if (!first) throw new Error("nothing drawn");
        if (asPicture) return pageToPicture(first, 1600);
        const made = await pagesToPdf(pages, { title: about, author, made: new Date() });
        return new Blob([made], { type: "application/pdf" });
      },
    };
  }, [draw, count, name, asPicture, about, author]);
  const { made, problem, again } = useMade(fault || step === "look" ? null : plan);

  // All looks and tables at once, only while the person chooses.
  const choosing = step === "look";
  const forLooks = useWithout(choosing ? shown : null, "look", "classic");
  const drawLooks = useMemo<Draw | null>(
    () =>
      forLooks && picture !== undefined
        ? (report) =>
            invoiceLookList.flatMap((look) =>
              paperDraw(
                { ...forLooks, style: { ...forLooks.style, look } },
                picture,
                line,
              )(report).slice(0, 1),
            )
        : null,
    [forLooks, picture, line],
  );
  const { drawing: looks } = useDrawing(drawLooks);
  const forTables = useWithout(choosing ? shown : null, "table", null);
  const drawTables = useMemo<Draw | null>(
    () => (forTables?.kind === "invoice" ? tableDraw(forTables) : null),
    [forTables],
  );
  const { drawing: tables } = useDrawing(drawTables);

  const setStyle = (style: InvoiceStyle) => change({ ...paper, style });
  const openBox = useCallback(
    (name: BoxName) => {
      const box = boxOf(paper, name);
      if (box) setOpen({ name, first: box.title ?? box.value });
    },
    [paper],
  );
  const box = open ? boxOf(paper, open.name) : null;
  const edited =
    open && box
      ? {
          ...box,
          first: open.first,
          error: troubles.boxes.get(open.name),
          heading: box.title === undefined ? undefined : "Change this title",
          hint:
            box.title === undefined
              ? undefined
              : `The new title is kept for your next ${kind === "invoice" ? "invoices" : "receipts"}.`,
        }
      : null;

  const trail = [{ name: "Invoices and receipts" }];
  const [first] = pages;
  const small = first ? <PagePreview page={first} label="Your file" /> : null;

  if (step === "join" && line)
    return (
      <PaperJoin
        waiting={plan ? { name: plan.name, picture: small } : undefined}
        onDone={() => {
          setWelcomed(true);
          go("ready", true);
        }}
        onBack={() => go("ready", true)}
      />
    );

  if (step === "after" && plan && !fault && !problem && !noDrawing)
    return (
      <ToolPage title={`Your ${kind} is saved`} trail={trail}>
        <Panel className="mx-auto max-w-[640px] overflow-hidden">
          <AfterDownload plan={plan} made={made} picture={small}>
            {onReceipt ? (
              <NextStep
                icon={<ReceiptText aria-hidden="true" />}
                title="Make a receipt for it"
                text="When your customer pays"
                onClick={onReceipt}
              />
            ) : null}
            <NextStep
              icon={<Pencil aria-hidden="true" />}
              title={`Change this ${kind}`}
              text="Everything is still here"
              onClick={onForm}
            />
            <NextStep
              icon={<Plus aria-hidden="true" />}
              title={`Make a new ${kind}`}
              text="Your business and your look stay"
              onClick={onNew}
            />
            <NextStep
              icon={<List aria-hidden="true" />}
              title="See all invoices and receipts"
              text={
                fresh >= REMIND
                  ? `${fresh} have no backup yet. Save one there.`
                  : "Find them again, and save a backup"
              }
              onClick={onList}
            />
          </AfterDownload>
        </Panel>
        <p className="mx-auto mt-6 max-w-[640px] text-[15px] leading-relaxed text-ink-soft">
          Do you make many of these every month?{" "}
          <a href={website.finance} className="font-bold text-primary underline underline-offset-4">
            See Finance Management from Corex
          </a>
        </p>
      </ToolPage>
    );

  if (choosing) {
    const table = style.table ?? invoiceLooks[style.look].table;
    return (
      <ToolPage title="Choose a look" trail={trail}>
        <Panel className="p-4 sm:p-6 lg:p-9">
          <p className="mb-4 text-ink-soft lg:text-[17px]">
            Your own {kind} in every look. Switch as often as you like.
          </p>
          <LookPicker
            label="Looks"
            options={invoiceLookList.map((value: InvoiceLook, i) => ({
              value,
              name: invoiceLooks[value].name,
              page: looks?.pages[i],
            }))}
            value={style.look}
            onChange={(look) => setStyle({ ...style, look })}
            first={8}
          />
          {kind === "invoice" ? (
            <>
              <h2 className="mt-8 mb-3 text-2xl font-extrabold tracking-[-0.02em]">Table</h2>
              <LookPicker
                label="Tables"
                more="tables"
                shape="600 / 200"
                options={invoiceTableList.map((value, i) => ({
                  value,
                  name: invoiceTables[value],
                  page: tables?.pages[i],
                }))}
                value={table}
                onChange={(table) => setStyle({ ...style, table })}
                first={4}
              />
            </>
          ) : null}
          <div className="mt-7">
            <PaperColor style={style} onChange={setStyle} />
          </div>
          <div className="sticky bottom-0 -mx-4 mt-4 -mb-4 rounded-b-[20px] bg-background/95 p-4 sm:-mx-6 sm:-mb-6 lg:static lg:m-0 lg:mt-7 lg:flex lg:justify-end lg:p-0">
            <Button
              variant="accent"
              size="lg"
              className="w-full lg:w-auto lg:px-10"
              // Chosen from the form, before the document is finished: back to the form.
              onClick={() => (fault ? onForm() : go("ready"))}
            >
              Use this look
            </Button>
          </div>
        </Panel>
      </ToolPage>
    );
  }

  return (
    <ToolPage title={`Check your ${kind}`} trail={trail}>
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:items-start lg:gap-12">
        <div className="mx-auto w-full lg:max-w-[600px]">
          <div className="grid gap-4">
            {pages.length ? (
              pages.map((page, i) => (
                <div
                  key={i}
                  className="overflow-hidden rounded-lg bg-white shadow-[0_30px_60px_-28px_rgb(5_47_45/0.6)] ring-1 ring-border"
                >
                  <PagePreview
                    page={page}
                    label={many ? `${about}, page ${i + 1} of ${count}` : about}
                    onTap={openBox}
                    active={open?.name}
                  />
                </div>
              ))
            ) : (
              <div className="aspect-[210/297] rounded-lg bg-white shadow-[0_30px_60px_-28px_rgb(5_47_45/0.6)] ring-1 ring-border" />
            )}
          </div>
          <p className="mt-3 text-center text-[15px] text-ink-soft">
            This is exactly what you download. Tap any text to change it.
          </p>
          {drawing?.missing.length ? (
            <p role="status" className="mt-2 text-center text-[15px] text-warning">
              We cannot print these signs, so they are left out: {drawing.missing.join(" ")}
            </p>
          ) : null}
        </div>
        <div className="lg:sticky lg:top-6 lg:rounded-[20px] lg:border lg:border-border lg:bg-background lg:p-8 lg:shadow-preview">
          {welcomed && person ? (
            <p
              role="status"
              className="mb-4 flex items-center gap-2.5 rounded-xl bg-tint p-4 font-semibold text-primary-dark"
            >
              <CircleCheck className="size-5 shrink-0" aria-hidden="true" />
              Welcome, {firstName(person)}. The line is gone.
            </p>
          ) : null}
          <div className="grid grid-cols-1 gap-6">
            <Button variant="secondary" size="lg" className="w-full" onClick={onForm}>
              <Pencil aria-hidden="true" />
              Change the {kind}
            </Button>
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-surface px-4 py-3">
              <p className="min-w-0">
                <span className="block text-sm text-muted">Look</span>
                <span className="block font-semibold">{invoiceLooks[style.look].name}</span>
              </p>
              <Button variant="outline" onClick={() => go("look")}>
                Choose a look
              </Button>
            </div>
            <PaperColor style={style} onChange={setStyle} />
            {kind === "receipt" ? (
              <div>
                <Choice
                  label="How many on a page?"
                  options={amounts}
                  value={style.two ? "two" : "one"}
                  onChange={(value) => setStyle({ ...style, two: value === "two" })}
                />
                {style.two ? (
                  <p className="mt-2 text-sm text-ink-soft">
                    One for your customer and one for you. Cut along the line.
                  </p>
                ) : null}
              </div>
            ) : null}
            <TextList
              title={`Texts on the ${kind}`}
              about="Tap a text on the page, or open the list"
              texts={boxesOf(
                paper,
                pages.flatMap((page) => page.spots.map(({ from }) => from)),
              ).map(({ name, label, value }) => ({ box: name, label, value }))}
              onOpen={openBox}
            />
            {many ? (
              <p className="text-[15px] text-ink-soft">
                Your {kind} has {count} pages, so the file is a PDF.
              </p>
            ) : (
              <Choice label="File" options={files} value={file} onChange={setFile} />
            )}
          </div>
          <div className="mt-6 border-t border-border pt-6">
            {fault || noDrawing ? (
              <div
                role="alert"
                className="rounded-xl border border-notice-border bg-notice-subtle p-4"
              >
                <p className="font-semibold">{noDrawing ?? fault?.[1]}</p>
                <Button
                  className="mt-3 w-full"
                  onClick={() => {
                    if (noDrawing) drawAgain();
                    else if (fault && boxOf(paper, fault[0])) openBox(fault[0]);
                    else onForm();
                  }}
                >
                  {noDrawing ? "Try again" : "Put it right"}
                </Button>
              </div>
            ) : plan ? (
              <GetFile
                plan={plan}
                made={made}
                problem={problem}
                again={again}
                onSaved={() => go("after")}
                person={person}
                onJoin={() => go("join")}
              />
            ) : null}
            {onReceipt ? (
              <Button variant="secondary" size="lg" className="mt-5 w-full" onClick={onReceipt}>
                <ReceiptText aria-hidden="true" />
                Make a receipt
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      <EditText
        text={edited}
        onChange={(value) => open && change(setBox(paper, open.name, value))}
        onPutBack={() => {
          if (!open || !box) return;
          change(
            box.title === undefined
              ? setBox(paper, open.name, open.first)
              : putTitleBack(paper, open.name),
          );
        }}
        onClose={() => setOpen(null)}
      />
    </ToolPage>
  );
}
