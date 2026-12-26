"use client";

import { useCallback, useEffect, useRef } from "react";
import { useDraft } from "../use-draft";
import { useToday } from "../use-today";
import {
  type Business,
  copyInvoice,
  emptyInvoice,
  emptyReceipt,
  habitsAfter,
  type InvoicePaper,
  isOnlyOffered,
  isSame,
  isUntouched,
  newInvoice,
  newReceipt,
  type Paper,
  type PaperKind,
  readBusiness,
  readHabits,
  readOpenInvoice,
  readOpenReceipt,
  readStyle,
  receiptAgain,
  receiptFor,
  type ReceiptPaper,
  styleAfter,
} from "./draft";
import { usePapers } from "./use-papers";

/**
 * The open invoice, the open receipt and the saved ones. A saved document keeps the business
 * and the look it was made with; a new one takes those that were used last.
 */
export function useWork() {
  const day = useToday();
  const business = useDraft("business", readBusiness);
  const style = useDraft("invoice-style", readStyle);
  const habits = useDraft("invoice-numbers", readHabits);
  const invoice = useDraft("invoice", readOpenInvoice);
  const receipt = useDraft("receipt", readOpenReceipt);
  const { papers, ready: papersReady, save, remove } = usePapers();
  const ready =
    day !== "" &&
    papersReady &&
    business.ready &&
    style.ready &&
    habits.ready &&
    invoice.ready &&
    receipt.ready;

  const { logo, ...ownBusiness } = business.value;
  const open = (kind: PaperKind): Paper => {
    const draft = kind === "invoice" ? invoice.value : receipt.value;
    const { id } = draft;
    // An empty form shows the next number and today. Nothing is saved before somebody types.
    const blank = isUntouched({ kind, content: draft.content });
    const content =
      blank && !draft.content.number && !draft.content.date
        ? kind === "invoice"
          ? newInvoice(papers, habits.value, day)
          : newReceipt(papers, habits.value, day)
        : draft.content;
    const saved = papers.find((paper) => paper.id === id && paper.kind === kind);
    return {
      id: saved ? id : "",
      kind,
      saved: saved?.saved ?? 0,
      business: saved?.business ?? ownBusiness,
      style: saved?.style ?? style.value,
      content,
    } as Paper;
  };
  const openInvoice = open("invoice") as InvoicePaper;
  const openReceipt = open("receipt") as ReceiptPaper;
  const savedOf = (paper: Paper) => papers.find(({ id }) => id === paper.id);

  const { set: setInvoice } = invoice;
  const { set: setReceipt } = receipt;
  const show = useCallback(
    ({ id, kind, content }: Pick<Paper, "id" | "kind" | "content">) => {
      if (kind === "invoice")
        setInvoice(() => ({ id, content: content as InvoicePaper["content"] }));
      else setReceipt(() => ({ id, content: content as ReceiptPaper["content"] }));
    },
    [setInvoice, setReceipt],
  );
  const fresh = useCallback(
    (kind: PaperKind) =>
      show({ id: "", kind, content: kind === "invoice" ? emptyInvoice() : emptyReceipt() }),
    [show],
  );

  // Left empty on an earlier day, only with another currency: that day is over.
  const looked = useRef(false);
  useEffect(() => {
    if (!ready || looked.current) return;
    looked.current = true;
    for (const paper of [openInvoice, openReceipt])
      if (isUntouched(paper) && paper.content.date !== day) fresh(paper.kind);
  }, [ready, openInvoice, openReceipt, day, fresh]);

  /** Puts the paper into the list, or changes it there. */
  const keep = (paper: Paper): Paper => {
    const before = savedOf(paper);
    if (before && isSame(before, paper)) return before;
    const kept = { ...paper, id: before?.id ?? crypto.randomUUID(), saved: Date.now() };
    save(kept);
    habits.set((now) => habitsAfter(now, kept, before));
    if (!before) show(kept);
    return kept;
  };
  /** Before another document takes the form: what was typed goes to the list. */
  const keepOpen = (kind: PaperKind) => {
    const paper = kind === "invoice" ? openInvoice : openReceipt;
    return isUntouched(paper) || isOnlyOffered(paper)
      ? papers
      : [...papers.filter((p) => p.id !== paper.id), keep(paper)];
  };
  /** The habits as they are after `keepOpen`, before the page has drawn again. */
  const habitsWith = (all: Paper[]) =>
    all
      .filter((paper) => !papers.includes(paper))
      .reduce((now, p) => habitsAfter(now, p, savedOf(p)), habits.value);

  return {
    day,
    ready,
    papers,
    logo,
    invoice: openInvoice,
    receipt: openReceipt,
    keep,
    setLogo: (logo: (typeof business.value)["logo"]) =>
      business.set((before) => ({ ...before, logo })),

    /**
     * Takes over what changed. The words of a saved document change in the list only with
     * `keep`, when they are finished.
     */
    change(before: Paper, next: Paper) {
      if (next.content !== before.content) show(next);
      if (next.business !== before.business) {
        // An old document has old details: only what was typed now counts for the next one.
        const typed = Object.entries(next.business).filter(
          ([key, value]) => value !== before.business[key as keyof Business],
        );
        business.set((now) => ({ ...now, ...Object.fromEntries(typed) }));
      }
      if (next.style !== before.style)
        style.set((now) => styleAfter(now, before.style, next.style));
      const saved = savedOf(before);
      if (!saved) return;
      if (next.business !== before.business || next.style !== before.style)
        save({ ...saved, business: next.business, style: next.style, saved: Date.now() });
    },

    /** Opens a saved document. One that is being changed goes on as it was left. */
    open(paper: Paper): Paper {
      const now = paper.kind === "invoice" ? openInvoice : openReceipt;
      if (now.id === paper.id) return now;
      keepOpen(paper.kind);
      show(paper);
      return paper;
    },
    startNew(kind: PaperKind) {
      keepOpen(kind);
      fresh(kind);
    },
    copy(paper: InvoicePaper) {
      const all = keepOpen("invoice");
      // Also of what was changed on it a moment ago.
      const from = all.find((one): one is InvoicePaper => one.id === paper.id) ?? paper;
      show({ id: "", kind: "invoice", content: copyInvoice(from, all, habitsWith(all), day) });
    },
    /** One tap turns an invoice into a receipt with the same look (TOOL-13). */
    makeReceipt(paper: InvoicePaper) {
      const from = paper.id === openInvoice.id ? (keep(openInvoice) as InvoicePaper) : paper;
      const begun = openReceipt.content;
      const isBegun = openReceipt.id === "" && begun.invoice?.id === from.id;
      const all = isBegun ? papers : keepOpen("receipt");
      const { receipt: last, receivedBy } = habitsWith(all);
      const offered = receiptFor(from, { papers: all, last, today: day, receivedBy });
      show({
        id: "",
        kind: "receipt",
        content: isBegun ? receiptAgain(begun, offered) : offered,
      });
      // The words stay those that were used last.
      const { look, table, color } = from.style;
      style.set((now) => ({ ...now, look, table, color }));
    },
    remove(paper: Paper) {
      remove(paper.id);
      const now = paper.kind === "invoice" ? openInvoice : openReceipt;
      if (now.id === paper.id) fresh(paper.kind);
    },
    /** The open one is in the list, just as it is. */
    isFinished(paper: Paper) {
      const saved = savedOf(paper);
      return saved !== undefined && isSame(saved, paper);
    },
  };
}
export type Work = ReturnType<typeof useWork>;
