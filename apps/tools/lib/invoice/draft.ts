import { CURRENCIES, formatMoney, money } from "@corex/core/money";
import * as z from "zod/mini";
import {
  invoiceLookList,
  type InvoiceTable,
  invoiceTableList,
  type InvoiceTitle,
  invoiceTitleList,
  invoiceTitles,
} from "@/content/invoices";
import { savedPicture } from "../draw/open-picture";
import { cutText, savedChoice, savedColor, savedDay, savedText, savedYes } from "../saved-text";
import { isEmptyItem, MOST, readAmount, sums, typedAmount } from "./sums";

export const limits = {
  business: 80,
  address: 160,
  contact: 80,
  taxNumber: 40,
  number: 24,
  customer: 80,
  details: 200,
  item: 200,
  amount: 24,
  notes: 600,
  taxName: 40,
  title: 40,
  line: 80,
  lines: 4,
  reason: 160,
  way: 40,
  reference: 60,
  person: 60,
  items: 100,
} as const;

const currency = savedChoice(CURRENCIES, "USD");
const amount = savedText(limits.amount);
const tax = z.catch(z.object({ name: savedText(limits.taxName), rate: amount }), {
  name: "",
  rate: "",
});
const other = z.catch(z.object({ on: savedYes, rate: amount }), { on: false, rate: "" });
const id = z.string().check(z.regex(/^[0-9a-z-]{8,40}$/i));

/** Who sends the invoice; the same for every document. */
const business = z.object({
  name: savedText(limits.business),
  address: savedText(limits.address),
  phone: savedText(limits.contact),
  email: savedText(limits.contact),
  taxNumber: savedText(limits.taxNumber),
});
export type Business = z.infer<typeof business>;
const businessDraft = z.extend(business, {
  logo: z.catch(z.nullable(savedPicture), null),
});
export type BusinessDraft = z.infer<typeof businessDraft>;

/** How it looks, also for the next document. */
const style = z.object({
  look: savedChoice(invoiceLookList, "classic"),
  /** null: the table and the color that belong to the look. */
  table: z.catch(z.nullable(z.enum(invoiceTableList as [InvoiceTable, ...InvoiceTable[]])), null),
  color: z.catch(z.nullable(savedColor), null),
  titles: z.pipe(
    z.catch(z.record(z.string(), z.unknown()), {}),
    // One title of a newer version must not take the others with it.
    z.transform((saved) => {
      const titles: Partial<Record<InvoiceTitle, string>> = {};
      for (const title of invoiceTitleList) {
        const text = saved[title];
        if (typeof text === "string") titles[title] = cutText(text, limits.title);
      }
      return titles;
    }),
  ),
  /** Two receipts on one page: a customer copy and a shop copy. */
  two: savedYes,
});
export type InvoiceStyle = z.infer<typeof style>;

const item = z.object({
  name: savedText(limits.item),
  quantity: amount,
  price: amount,
});
export type InvoiceItem = z.infer<typeof item>;
export const newItem = (): InvoiceItem => ({ name: "", quantity: "1", price: "" });

/** The person's own lines, such as "Order number" with "A-118". */
const lines = z.pipe(
  z.catch(z.array(z.object({ name: savedText(limits.title), value: savedText(limits.line) })), []),
  z.transform((lines) => lines.slice(0, limits.lines)),
);

const invoice = z.object({
  number: savedText(limits.number),
  date: savedDay,
  due: savedDay,
  currency,
  customer: savedText(limits.customer),
  details: savedText(limits.details),
  lines,
  items: z.pipe(
    z.catch(z.array(item), []),
    z.transform((items) => (items.length ? items.slice(0, limits.items) : [newItem()])),
  ),
  discount: z.catch(
    z.object({ kind: savedChoice(["percent", "amount"], "percent"), value: amount }),
    { kind: "percent", value: "" },
  ),
  tax,
  delivery: amount,
  deposit: amount,
  notes: savedText(limits.notes),
  other,
});
export type Invoice = z.infer<typeof invoice>;

const receipt = z.object({
  number: savedText(limits.number),
  date: savedDay,
  currency,
  from: savedText(limits.customer),
  details: savedText(limits.details),
  lines,
  amount,
  reason: savedText(limits.reason),
  way: savedText(limits.way),
  reference: savedText(limits.reference),
  receivedBy: savedText(limits.person),
  /** Typed, unless it pays an invoice in the same currency: then it is counted. */
  left: amount,
  /** The invoice it pays and what was still to pay before, in cents of the invoice. */
  invoice: z.catch(
    z.nullable(
      z.object({
        id,
        due: z.catch(z.string().check(z.regex(/^\d{1,11}$/)), "0"),
        currency,
      }),
    ),
    null,
  ),
});
export type Receipt = z.infer<typeof receipt>;

/** A saved invoice or receipt, with the business and the look it had on that day. */
const common = {
  id,
  /** When it was last changed, in milliseconds. */
  saved: z.int().check(z.minimum(0), z.maximum(8_640_000_000_000_000)),
  business,
  style,
};
const paper = z.discriminatedUnion("kind", [
  z.object({ ...common, kind: z.literal("invoice"), content: invoice }),
  z.object({ ...common, kind: z.literal("receipt"), content: receipt }),
]);
export type Paper = z.infer<typeof paper>;
export type InvoicePaper = Extract<Paper, { kind: "invoice" }>;
export type ReceiptPaper = Extract<Paper, { kind: "receipt" }>;
export type PaperKind = Paper["kind"];

/** A saved document made fit for use, or null when it is none. */
export function readPaper(saved: unknown): Paper | null {
  const found = paper.safeParse(saved);
  return found.success ? found.data : null;
}

const reader =
  <T>(schema: z.ZodMiniType<T>) =>
  (saved: unknown): T => {
    const found = schema.safeParse(saved ?? {});
    return found.success ? found.data : schema.parse({});
  };
export const readBusiness = reader(businessDraft);
export const readStyle = reader(style);

/** The document on the page: its place in the list and what was typed. */
const open = <T>(content: z.ZodMiniType<T>) => z.object({ id: z.catch(id, ""), content });
export type OpenInvoice = { id: string; content: Invoice };
export type OpenReceipt = { id: string; content: Receipt };
export const readOpenInvoice = (saved: unknown): OpenInvoice =>
  open(invoice).safeParse(saved).data ?? { id: "", content: emptyInvoice() };
export const readOpenReceipt = (saved: unknown): OpenReceipt =>
  open(receipt).safeParse(saved).data ?? { id: "", content: emptyReceipt() };

/** What the next document starts with: the last numbers, and the answers that stay the same. */
const habits = z.object({
  invoice: savedText(limits.number),
  receipt: savedText(limits.number),
  receivedBy: savedText(limits.person),
  currency,
  /** The currency of receipts without an invoice; null as long as there was none. */
  paidIn: z.catch(z.nullable(z.enum(CURRENCIES)), null),
  tax,
  other,
});
export type Habits = z.infer<typeof habits>;
export const readHabits = reader(habits);

export const emptyInvoice = (): Invoice => invoice.parse({});
export const emptyReceipt = (): Receipt => receipt.parse({ way: "Cash" });

export const titleOf = (style: InvoiceStyle, title: InvoiceTitle): string =>
  style.titles[title] ?? invoiceTitles[title];

/**
 * "0024" becomes "0025", "INV-2026-099" becomes "INV-2026-100" and "001/2026" becomes
 * "002/2026": a year at the end is not what counts.
 */
export function nextNumber(last: string): string {
  const found =
    /^(.*?)(\d{1,15})(\D+20\d\d)$/.exec(last.trim()) ?? /^(.*?)(\d{1,15})(\D*)$/.exec(last.trim());
  if (!found) return last.trim() ? `${last.trim()} 2`.slice(-limits.number) : "0001";
  const [, before = "", digits = "", after = ""] = found;
  const end = `${(BigInt(digits) + 1n).toString().padStart(digits.length, "0")}${after}`;
  // Longer than the box: the words in front give way, never the number.
  return before.slice(0, Math.max(0, limits.number - end.length)) + end;
}

/** The number for a new document: one more than the last one made, and not used yet. */
export function freeNumber(papers: Paper[], kind: PaperKind, last: string): string {
  const same = papers.filter((p) => p.kind === kind);
  const newest = same.reduce<Paper | null>(
    (found, p) => (!found || p.saved > found.saved ? p : found),
    null,
  );
  const used = new Set(same.map((p) => p.content.number.trim()));
  let number = nextNumber(last || (newest?.content.number ?? ""));
  while (used.has(number)) number = nextNumber(number);
  return number;
}

/** A new invoice for today, with the next number. */
export function newInvoice(papers: Paper[], habits: Habits, today: string): Invoice {
  const { currency, tax, other } = habits;
  const number = freeNumber(papers, "invoice", habits.invoice);
  return { ...emptyInvoice(), number, date: today, currency, tax, other };
}

export function newReceipt(papers: Paper[], habits: Habits, today: string): Receipt {
  const { receivedBy } = habits;
  const currency = habits.paidIn ?? habits.currency;
  const number = freeNumber(papers, "receipt", habits.receipt);
  return { ...emptyReceipt(), number, date: today, currency, receivedBy };
}

/** The same invoice for another day. The old dates and the old deposit do not count for it. */
export function copyInvoice(
  { content }: InvoicePaper,
  papers: Paper[],
  habits: Habits,
  today: string,
): Invoice {
  const number = freeNumber(papers, "invoice", habits.invoice);
  return { ...content, number, date: today, due: "", deposit: "" };
}

/**
 * What is remembered when a document is finished. `saved` is how the list had it before. The
 * newest number counts on, also when it is corrected; an older one does not turn it back.
 */
export function habitsAfter(before: Habits, paper: Paper, saved: Paper | undefined): Habits {
  const { content } = paper;
  const newest = !saved || saved.content.number === before[paper.kind];
  const number = newest ? content.number : before[paper.kind];
  if (paper.kind === "receipt")
    return {
      ...before,
      receipt: number,
      // An invoice paid in the other currency says nothing about the next document.
      paidIn: paper.content.invoice ? before.paidIn : paper.content.currency,
      receivedBy: paper.content.receivedBy,
    };
  const { currency, tax, other } = paper.content;
  return { ...before, invoice: number, currency, tax, other };
}

/** Nothing was typed that anybody would miss. */
export function isUntouched(paper: Pick<Paper, "kind" | "content">): boolean {
  const typed = (...texts: string[]) => texts.some((text) => text.trim());
  const { details, lines } = paper.content;
  if (typed(details, ...lines.map(({ value }) => value))) return false;
  if ("items" in paper.content) {
    const { customer, items, delivery, deposit, notes, discount } = paper.content;
    return items.every(isEmptyItem) && !typed(customer, delivery, deposit, notes, discount.value);
  }
  const { from, amount, reason, reference, invoice } = paper.content;
  return !invoice && !typed(from, amount, reason, reference);
}

/** A receipt just as it was offered for its invoice. Nothing is lost when it goes. */
export function isOnlyOffered({ id, kind, content }: Paper): boolean {
  if (kind !== "receipt" || id !== "") return false;
  const { invoice, amount, currency, reference, way } = content;
  if (!invoice || currency !== invoice.currency) return false;
  const offered = BigInt(invoice.due) > 0n ? typedAmount(BigInt(invoice.due)) : "";
  return amount === offered && !reference.trim() && way === emptyReceipt().way;
}

/** The look for the next document: only what was changed on this one is taken over. */
export function styleAfter(now: InvoiceStyle, before: InvoiceStyle, next: InvoiceStyle) {
  const titles = Object.fromEntries(
    invoiceTitleList.flatMap((title) => {
      const from = before.titles[title] === next.titles[title] ? now : next;
      const text = from.titles[title];
      return text === undefined ? [] : [[title, text]];
    }),
  );
  const rest = Object.fromEntries(
    Object.entries(next).filter(([key, value]) => value !== before[key as keyof InvoiceStyle]),
  );
  return { ...now, ...rest, titles };
}

/** The same paper: the time it was saved does not count. */
export const isSame = (a: Paper, b: Paper): boolean =>
  JSON.stringify(readPaper({ ...a, saved: 0 })) === JSON.stringify(readPaper({ ...b, saved: 0 }));

/** What an invoice is still worth after the receipts that were made for it. */
export function stillToPay(invoice: InvoicePaper, papers: Paper[], except = ""): bigint {
  const paid = papers.reduce((sum, p) => {
    if (p.kind !== "receipt" || p.id === except || p.content.invoice?.id !== invoice.id) return sum;
    // Another currency was counted at a rate nobody wrote down, so it is left out (TOOL-10).
    if (p.content.currency !== invoice.content.currency) return sum;
    const found = readAmount(p.content.amount, p.content.currency);
    return typeof found === "bigint" ? sum + found : sum;
  }, 0n);
  const due = sums(invoice.content).balance - paid;
  return due > 0n ? due : 0n;
}

/** One tap turns an invoice into a receipt that names it (TOOL-13). */
export function receiptFor(
  from: InvoicePaper,
  {
    papers,
    last,
    today,
    receivedBy,
  }: { papers: Paper[]; last: string; today: string; receivedBy: string },
): Receipt {
  const { content } = from;
  const due = stillToPay(from, papers);
  return {
    ...emptyReceipt(),
    number: freeNumber(papers, "receipt", last),
    date: today,
    currency: content.currency,
    from: content.customer,
    details: content.details,
    lines: content.lines,
    amount: due > 0n ? typedAmount(due) : "",
    reason: cutText(`${titleOf(from.style, "invoice")} ${content.number}`.trim(), limits.reason),
    receivedBy,
    invoice: { id: from.id, due: String(due > MOST ? MOST : due), currency: content.currency },
  };
}

/**
 * The receipt that was begun for this invoice and left: what was typed stays, and what comes
 * from the invoice is new. The amount stays as long as the invoice asks for the same.
 */
export function receiptAgain(begun: Receipt, offered: Receipt): Receipt {
  const same = begun.invoice?.due === offered.invoice?.due;
  const { number, date, way, reference, receivedBy } = begun;
  const { currency, amount, left } = same ? begun : offered;
  return { ...offered, number, date, way, reference, receivedBy, currency, amount, left };
}

export type ReceiptSums = {
  amount: bigint;
  /** Below zero when more was paid than was due; null when nobody said. */
  left: bigint | null;
  troubles: { at: "amount" | "left"; why: "empty" | "not-a-number" | "too-much" | "zero" }[];
};

export function receiptSums(receipt: Receipt): ReceiptSums {
  const troubles: ReceiptSums["troubles"] = [];
  const read = (at: "amount" | "left") => {
    const found = readAmount(receipt[at], receipt.currency);
    if (typeof found !== "string") return found;
    troubles.push({ at, why: found === "bad" ? "not-a-number" : "too-much" });
    return undefined;
  };
  const amount = read("amount");
  if (amount === null) troubles.push({ at: "amount", why: "empty" });
  if (amount === 0n) troubles.push({ at: "amount", why: "zero" });
  // Paid in the other currency: only the person knows what that leaves.
  const left =
    receipt.invoice?.currency === receipt.currency
      ? BigInt(receipt.invoice.due) - (amount ?? 0n)
      : read("left");
  return { amount: amount ?? 0n, left: left ?? null, troubles };
}

/** The total of a document, for the list. */
export function amountOf(paper: Paper): string {
  const cents =
    paper.kind === "invoice" ? sums(paper.content).total : receiptSums(paper.content).amount;
  return formatMoney(money(cents, paper.content.currency));
}

export const personOf = (paper: Paper): string =>
  paper.kind === "invoice" ? paper.content.customer : paper.content.from;

const plainText = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The list, newest first. Every word that was typed must be found somewhere. */
export function searchPapers(papers: Paper[], typed: string): Paper[] {
  const words = plainText(typed).split(/\s+/).filter(Boolean);
  return papers
    .filter((paper) => {
      const about = plainText(
        [titleOf(paper.style, paper.kind), paper.kind, paper.content.number, personOf(paper)].join(
          " ",
        ),
      );
      return words.every((word) => about.includes(word));
    })
    .toSorted((a, b) => b.content.date.localeCompare(a.content.date) || b.saved - a.saved);
}
