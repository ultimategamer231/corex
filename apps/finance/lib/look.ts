// How the documents of this business look (document_look), and an example to try it on.
import { rows } from "@corex/product/queries";
import type { InvoiceDoc, Look, PaperData } from "./document";
import type { FinanceDb } from "./supabase";
import { words } from "@/words";

const W = words.setup.documents;
export const LAYOUTS = ["classic", "band", "plain"] as const;
/** Documents with their own numbers. */
export const DOCUMENT_NUMBERS = ["invoice", "quote", "credit_note", "receipt"] as const;

/** The same as in the table, for a business that never changed anything. */
const USUAL: Look = {
  layout: "classic",
  color: "#2c2f8f",
  invoice_title: words.papers.invoice,
  invoice_prefix: "INV-",
  quote_prefix: "QUO-",
  credit_note_prefix: "CN-",
  receipt_prefix: "RCT-",
  invoice_words: null,
  quote_words: null,
  receipt_words: null,
  tax_number: null,
  show_quantity: true,
  show_price: true,
  show_tax: true,
};

export async function loadLook(db: FinanceDb): Promise<Look> {
  const look = await db
    .from("document_look")
    .select(
      "layout, color, invoice_title, invoice_prefix, quote_prefix, credit_note_prefix, receipt_prefix, invoice_words, quote_words, receipt_words, tax_number, show_quantity, show_price, show_tax",
    )
    .maybeSingle()
    .then(rows);
  return look ? { ...look, layout: look.layout as Look["layout"] } : USUAL;
}

/** An invoice nobody sent, to show the look on. */
export function exampleInvoice({
  seller,
  look,
  pay,
  tax,
  currency,
  country,
  date,
  due,
}: Omit<PaperData, "buyer"> & {
  tax: { name: string; percent: number } | null;
  currency: string;
  country: string;
  date: string;
  due: string;
}): InvoiceDoc {
  const lines = [
    { description: W.sampleItem, note: W.sampleNote, quantity: 2, price: 12_500, amount: 25_000 },
    { description: W.sampleOther, note: null, quantity: 1, price: 15_000, amount: 15_000 },
  ].map((l) => ({ ...l, tax_name: tax?.name ?? null, tax_percent: tax?.percent ?? null }));
  const net = 40_000;
  const added = tax ? Math.round((net * tax.percent) / 100) : 0;
  const total = net + added;
  return {
    kind: "invoice",
    id: "",
    contact: "",
    country,
    paper: {
      seller,
      look,
      pay,
      buyer: { name: W.sampleCustomer, address: null, phone: null, email: null, tax_number: null },
    },
    currency,
    tax_included: false,
    total,
    tax: added,
    lines,
    taxes: tax ? [{ ...tax, on: net, tax: added }] : [],
    number: `${look.invoice_prefix}000012`,
    status: "issued",
    void_reason: null,
    date,
    due,
    reference: null,
    notes: null,
    paid: 0,
    credited: 0,
    open: total,
    settled: [],
    mark: null,
  };
}
