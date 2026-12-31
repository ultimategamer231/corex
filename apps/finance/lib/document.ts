// One document as the database gives it (read_document), for paper, the screen and the private link.

export const DOCUMENTS = ["invoice", "quote", "credit_note", "receipt", "statement"] as const;
export type DocumentKind = (typeof DOCUMENTS)[number];
export const isDocumentKind = (kind: string | undefined): kind is DocumentKind =>
  DOCUMENTS.some((k) => k === kind);

type Person = {
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  tax_number: string | null;
};
export type Look = {
  layout: "classic" | "band" | "plain";
  color: string;
  invoice_title: string;
  invoice_prefix: string;
  quote_prefix: string;
  credit_note_prefix: string;
  receipt_prefix: string;
  invoice_words: string | null;
  quote_words: string | null;
  receipt_words: string | null;
  tax_number: string | null;
  show_quantity: boolean;
  show_price: boolean;
  show_tax: boolean;
};
export type PayDetail = {
  kind: "bank" | "mobile_money" | "other";
  company: string;
  holder: string;
  number: string;
  note: string | null;
};
/** Kept with a document when it is sent, so it never changes afterwards (FIN-19, FIN-96). */
export type PaperData = {
  seller: Person & { tagline: string | null; logo: string | null };
  buyer: Person;
  look: Look;
  pay: PayDetail[];
};
export type Method = "cash" | "mobile_money" | "bank" | "other";

type Base = { id: string; country: string; contact: string; paper: PaperData };
type Lines = {
  currency: string;
  tax_included: boolean;
  total: number;
  tax: number;
  lines: {
    description: string;
    note?: string | null;
    quantity: number | null;
    price?: number;
    discount?: number;
    tax_name: string | null;
    tax_percent: number | null;
    amount: number;
  }[];
  taxes: { name: string; percent: number; on: number; tax: number }[];
};
export type InvoiceDoc = Base &
  Lines & {
    kind: "invoice";
    number: string | null;
    status: "draft" | "issued" | "partially_paid" | "paid" | "void";
    void_reason: string | null;
    date: string | null;
    due: string | null;
    reference: string | null;
    notes: string | null;
    paid: number;
    credited: number;
    open: number;
    settled: {
      date: string;
      amount: number;
      kind: "payment" | "credit" | "credit_note";
      number: string | null;
    }[];
    mark: { number: string; code: string | null; at: string } | null;
  };
export type QuoteDoc = Base &
  Lines & {
    kind: "quote";
    number: string | null;
    status: "draft" | "sent" | "accepted" | "declined";
    date: string | null;
    due: string | null;
    reference: string | null;
    notes: string | null;
  };
export type CreditNoteDoc = Base &
  Lines & {
    kind: "credit_note";
    number: string;
    status: "issued" | "void";
    void_reason: string | null;
    date: string;
    reason: string;
    invoice: string;
    /** What was paid already and is credit of the customer now. */
    credit: number;
  };
export type ReceiptDoc = Base & {
  kind: "receipt";
  number: string;
  status: "posted" | "void";
  void_reason: string | null;
  date: string;
  method: Method;
  reference: string | null;
  currency: string;
  total: number;
  credit: number;
  uses: { invoice: string; currency: string; amount: number; total: number; open: number }[];
};
export type StatementDoc = Base & {
  kind: "statement";
  from: string;
  to: string;
  rows: {
    currency: string;
    line: number;
    date: string;
    source: string | null;
    what: string | null;
    charged: number;
    paid: number;
    open: number;
  }[];
};
/** What the business wants from a supplier. It has no private link and is no debt. */
export type OrderDoc = Base &
  Lines & {
    kind: "order";
    number: string | null;
    status: "draft" | "sent" | "done" | "cancelled";
    end_reason: string | null;
    date: string;
    /** When the goods should come. */
    due: string | null;
    notes: string | null;
  };
export type SalesDocument = InvoiceDoc | QuoteDoc | CreditNoteDoc | ReceiptDoc | StatementDoc;
