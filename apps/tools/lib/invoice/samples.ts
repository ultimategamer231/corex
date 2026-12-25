// For tests only: documents with usual, short, long and odd texts (TOOL-19).
import {
  emptyInvoice,
  emptyReceipt,
  type InvoicePaper,
  limits,
  readStyle,
  type ReceiptPaper,
} from "./draft";

const base = { id: "sample-0001", saved: 1, style: readStyle(undefined) };
const business = {
  name: "Golden Thread Tailoring",
  address: "12 Palm Grove Lane, Monrovia",
  phone: "+231 77 000 0118",
  email: "hello@goldenthread.example",
  taxNumber: "",
};

export const usualInvoice: InvoicePaper = {
  ...base,
  kind: "invoice",
  business,
  content: {
    ...emptyInvoice(),
    number: "0024",
    date: "2026-12-28",
    due: "2027-01-11",
    customer: "Riverside Learning Center",
    details: "Mrs. Hawa Kollie, Front Office\nPaynesville",
    lines: [],
    items: [
      { name: "School uniform, sizes 8 to 12", quantity: "40", price: "12.50" },
      { name: "PE shirt with printed logo", quantity: "40", price: "4.75" },
      { name: "Name tag, sewn on", quantity: "80", price: "0.35" },
    ],
    discount: { kind: "percent", value: "5" },
    delivery: "15",
    deposit: "300",
    notes: "Uniforms are ready for fitting from 4 January. Pay by mobile money or at the shop.",
    other: { on: true, rate: "185.00" },
  },
};
export const usualReceipt: ReceiptPaper = {
  ...base,
  kind: "receipt",
  business,
  content: {
    ...emptyReceipt(),
    number: "0017",
    date: "2027-01-08",
    from: "Riverside Learning Center",
    details: "Mrs. Hawa Kollie, Front Office\nPaynesville",
    amount: "397.10",
    reason: "Invoice 0024, school uniforms",
    way: "Mobile money",
    reference: "MM 4471 2093",
    receivedBy: "Comfort Gaye",
    invoice: { id: "sample-0001", due: "39710", currency: "USD" },
  },
};

const words = "Mandingo Kpelle Restaurant and Catering Service of Gbarnga City ";
/** The longest text a box takes, in words or without any space. */
const full = (kind: "words" | "letters") => (most: number) =>
  kind === "words" ? words.repeat(12).slice(0, most).trim() : "W".repeat(most);

function fullPapers(kind: "words" | "letters"): { invoice: InvoicePaper; receipt: ReceiptPaper } {
  const text = full(kind);
  const lines = (most: number) => (kind === "words" ? text(most) : "W\n".repeat(most / 2));
  const own = {
    name: text(limits.business),
    address: lines(limits.address),
    phone: text(limits.contact),
    email: text(limits.contact),
    taxNumber: text(limits.taxNumber),
  };
  const common = {
    number: text(limits.number),
    date: "2026-09-28",
    details: lines(limits.details),
    lines: Array.from({ length: limits.lines }, () => ({
      name: text(limits.title),
      value: text(limits.line),
    })),
  };
  return {
    invoice: {
      ...base,
      kind: "invoice",
      business: own,
      content: {
        ...emptyInvoice(),
        ...common,
        currency: "LRD",
        due: "2027-09-28",
        customer: text(limits.customer),
        items: Array.from({ length: 40 }, (_, i) => ({
          name: i % 3 ? `Item ${i}` : text(limits.item),
          quantity: i ? "12.125" : "999,999",
          price: i ? "17,777.77" : "900.00",
        })),
        discount: { kind: "percent", value: "12.125" },
        tax: { name: text(limits.taxName), rate: "17.125" },
        delivery: "123,456.78",
        deposit: "800,000,000.00",
        notes: lines(limits.notes),
        other: { on: true, rate: "185.123456" },
      },
    },
    receipt: {
      ...base,
      kind: "receipt",
      business: own,
      content: {
        ...emptyReceipt(),
        ...common,
        currency: "LRD",
        from: text(limits.customer),
        amount: "777,777,777.77",
        reason: text(limits.reason),
        way: text(limits.way),
        reference: text(limits.reference),
        receivedBy: text(limits.person),
        left: "222,222,222.22",
      },
    },
  };
}

const { invoice: longInvoice, receipt: longReceipt } = fullPapers("words");
const { invoice: oddInvoice, receipt: oddReceipt } = fullPapers("letters");

/** Hardly anything typed. */
const shortInvoice: InvoicePaper = {
  ...usualInvoice,
  business: { name: "A", address: "", phone: "", email: "", taxNumber: "" },
  content: { ...emptyInvoice(), customer: "B", items: [{ name: "C", quantity: "1", price: "1" }] },
};
const shortReceipt: ReceiptPaper = {
  ...usualReceipt,
  business: shortInvoice.business,
  content: { ...emptyReceipt(), amount: "0.01" },
};

export const invoiceSamples = {
  usual: usualInvoice,
  short: shortInvoice,
  long: longInvoice,
  odd: oddInvoice,
};
export const receiptSamples = {
  usual: usualReceipt,
  short: shortReceipt,
  long: longReceipt,
  odd: oddReceipt,
};
