// An entry of the journal as the pages show it, from the server or from the copy on a device.
import { words } from "@/words";

const K = words.books.kinds;

export type JournalLine = {
  line_no: number;
  account: string;
  code: string;
  contact: string | null;
  /** Its project and branch. Not in the copy on a device. */
  label?: string | null;
  debit: number;
  credit: number;
  currency: string;
  /** The amount in its own currency. */
  minor: number;
};
export type JournalEntry = {
  id: string;
  number: number;
  date: string;
  madeAt: string;
  what: string;
  /** Where its document is. */
  document: string | null;
  reason: string | null;
  corrects: { id: string; number: number } | null;
  lines: JournalLine[];
  /** One side, in the main currency. */
  amount: number;
};

/** Where the document behind an entry is. */
export function documentOf(entry: { source: string; sourceId: string }): string | null {
  if (entry.source === "money") return `/transactions/${entry.sourceId}`;
  if (entry.source === "sales_invoice") return `/invoices/${entry.sourceId}`;
  if (entry.source === "credit_note") return `/invoices/credit-notes/${entry.sourceId}`;
  if (entry.source === "money_account") return "/accounts";
  if (entry.source === "bill") return `/bills/${entry.sourceId}`;
  if (entry.source === "tax_return") return `/taxes/${entry.sourceId}`;
  if (entry.source === "by_hand") return `/journal/by-hand/${entry.sourceId}`;
  if (entry.source === "day_total") return `/day-totals/${entry.sourceId}`;
  if (entry.source === "delivery") return `/stock/deliveries/${entry.sourceId}`;
  if (entry.source === "stock_count") return `/stock/counts/${entry.sourceId}`;
  if (entry.source === "thing") return `/owned/${entry.sourceId}`;
  if (entry.source === "loan") return `/loans/${entry.sourceId}`;
  if (entry.source === "stock_change") return `/stock/changes/${entry.sourceId}`;
  return null;
}

/** What an entry is about: its kind, and for money whether it came, went or only moved. */
export function kindName(source: string, own: readonly number[]): string {
  if (source !== "money") return source in K ? K[source as keyof typeof K] : K.other;
  const came = own.some((n) => n > 0);
  const went = own.some((n) => n < 0);
  return came && went ? K.transfer : came ? K.in : K.out;
}
