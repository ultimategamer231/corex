// The document data that both the on-screen preview and the PDF render (SPEC-ADMIN.md 9.4:
// "the on-screen preview and the PDF use the same data and must match").
import type { BillingDocData } from "@corex/pdf";
import type { BillingSettings } from "./billing-settings";
import { percentText } from "./billing-settings";
import { money } from "./clients";
import { addDays, formatDateTime } from "./format";
import type { InvoiceLineRow, InvoiceSummary } from "./invoices-data";
import { methodLabel } from "./invoices";

export type BillTo = { name: string; lines: string[] };

const longDay = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function fullDay(value: string | null | undefined): string {
  if (!value) return "—";
  const day = value.length > 10 ? new Date(value).toISOString().slice(0, 10) : value;
  return longDay.format(new Date(`${day}T00:00:00Z`));
}

function companyLines(b: BillingSettings): string[] {
  return [b.company.address, b.company.taxId ? `TIN ${b.company.taxId}` : null].filter(
    (l): l is string => Boolean(l),
  );
}

/** `termsDays` null: due on its own date (a renewal), not days after sending. */
function footer(b: BillingSettings, termsDays: number | null) {
  return {
    questions: [b.company.email, b.company.phone, b.company.website].filter((l): l is string =>
      Boolean(l),
    ),
    paymentInfo: b.paymentInstructions ?? "Add payment instructions in Settings.",
    terms:
      b.invoiceTerms ??
      (termsDays === null
        ? "Payment is due on the due date shown above."
        : termsDays === 0
          ? "Payment is due on the invoice date."
          : `Payment is due within ${termsDays} days.`),
  };
}

/** A posted payment as the invoice lists it under "Payments received". */
export type InvoicePayment = {
  receivedAt: string;
  method: string;
  receiptNumber: string | null;
  amountMinor: number;
};

/** An invoice as the client receives it. */
export function invoiceDocument(
  invoice: InvoiceSummary,
  lines: InvoiceLineRow[],
  billing: BillingSettings,
  billTo: BillTo,
  now = new Date(),
  payments: InvoicePayment[] = [],
): BillingDocData {
  const c = invoice.currency;
  const draft = invoice.status === "draft";
  const terms = invoice.payment_terms_days ?? billing.termsDays;
  // Sent today, it is due on the last day already paid, and never sooner than in a week.
  const renewalDue =
    invoice.kind === "renewal" && invoice.renewal_for
      ? [addDays(invoice.renewal_for, -1), addDays(now.toISOString().slice(0, 10), 7)].sort().at(-1)
      : null;
  const totals: BillingDocData["totals"] = [
    { label: "Subtotal", value: money(invoice.subtotal_minor, c) },
  ];
  if (invoice.discount_minor > 0) {
    totals.push({
      label:
        invoice.discount_type === "percent" && invoice.discount_value !== null
          ? `Discount (${Number(invoice.discount_value)}%)`
          : "Discount",
      value: `-${money(invoice.discount_minor, c)}`,
    });
  }
  if (invoice.tax_minor > 0) {
    totals.push({
      label: `${billing.taxLabel} (${percentText(invoice.tax_rate_bp)})`,
      value: money(invoice.tax_minor, c),
    });
  }
  const paid = invoice.paidMinor > 0 && !draft;
  if (paid) {
    totals.push({ label: "Total", value: money(invoice.total_minor, c), strong: true });
    totals.push({ label: "Paid", value: `-${money(invoice.paidMinor, c)}` });
  }
  const status: BillingDocData["status"] =
    invoice.status === "paid"
      ? { label: "PAID IN FULL", tone: "paid" }
      : invoice.status === "partially_paid"
        ? { label: "PART PAID", tone: "part" }
        : null;
  return {
    kind: "invoice",
    company: { name: billing.company.name, lines: companyLines(billing) },
    number: invoice.display_number,
    watermark: draft ? "DRAFT" : invoice.status === "void" ? "VOID" : null,
    meta: [
      { label: "Issued", value: invoice.issue_date ? fullDay(invoice.issue_date) : "on sending" },
      {
        label: "Due",
        value:
          invoice.due_date || renewalDue
            ? fullDay(invoice.due_date ?? renewalDue)
            : `${terms} days after sending`,
      },
    ],
    status,
    billTo,
    facts: [],
    highlight: null,
    lines: lines.map((l) => ({
      title: l.description,
      details: l.details,
      quantity: String(Number(l.quantity)),
      unit: money(l.unit_amount_minor, c),
      amount: money(l.amount_minor, c),
    })),
    totals,
    grand: {
      label: paid ? "BALANCE DUE" : "TOTAL DUE",
      value: money(
        draft || invoice.status === "void" ? invoice.total_minor : invoice.balanceMinor,
        c,
      ),
      tone: "primary",
    },
    note: invoice.notes,
    payments: payments.map((p) => ({
      label: [fullDay(p.receivedAt), methodLabel(p.method), p.receiptNumber]
        .filter(Boolean)
        .join(" · "),
      amount: money(p.amountMinor, c),
    })),
    ...footer(billing, renewalDue ? null : terms),
    generatedAt: formatDateTime(now),
  };
}

export type ReceiptInput = {
  number: string | null;
  issuedAt: string;
  voided: boolean;
  amountMinor: number;
  currency: string;
  method: string;
  reference: string | null;
  receivedAt: string;
  invoiceNumber: string | null;
  invoiceTotalMinor: number;
  balanceAfterMinor: number;
  /** A renewal that is paid in full: the last day it pays for (END-05). */
  paidUntil?: string | null;
};

/** A receipt for one payment (PAY-03). */
export function receiptDocument(
  r: ReceiptInput,
  billing: BillingSettings,
  billTo: BillTo,
  now = new Date(),
): BillingDocData {
  const c = r.currency;
  const paidBefore = r.invoiceTotalMinor - r.balanceAfterMinor - r.amountMinor;
  const status: BillingDocData["status"] = r.voided
    ? { label: "VOID", tone: "due" }
    : r.balanceAfterMinor <= 0
      ? { label: "PAID IN FULL", tone: "paid" }
      : { label: "PART PAID", tone: "part" };
  return {
    kind: "receipt",
    company: { name: billing.company.name, lines: companyLines(billing) },
    number: r.number,
    watermark: r.voided ? "VOID" : null,
    meta: [{ label: "Issued", value: fullDay(r.issuedAt) }],
    status,
    billTo,
    facts: [
      { label: "Invoice reference", value: r.invoiceNumber ?? "—" },
      { label: "Payment method", value: methodLabel(r.method) },
      { label: "Received on", value: fullDay(r.receivedAt) },
      ...(r.paidUntil && !r.voided ? [{ label: "Paid until", value: fullDay(r.paidUntil) }] : []),
    ],
    highlight: {
      value: money(r.amountMinor, c),
      note: r.voided
        ? "This receipt is void: its payment was cancelled."
        : r.balanceAfterMinor <= 0
          ? "Balance cleared"
          : `Balance remaining ${money(r.balanceAfterMinor, c)}`,
    },
    lines: [
      {
        title: `Payment against invoice ${r.invoiceNumber ?? ""}`.trim(),
        details: [methodLabel(r.method), r.reference].filter(Boolean).join(" · ") || null,
        quantity: "1",
        unit: money(r.amountMinor, c),
        amount: money(r.amountMinor, c),
      },
    ],
    totals: [
      { label: "Invoice total", value: money(r.invoiceTotalMinor, c) },
      { label: "Paid before this receipt", value: money(Math.max(paidBefore, 0), c) },
      { label: "This payment", value: money(r.amountMinor, c), strong: true },
    ],
    grand: {
      label: "OUTSTANDING BALANCE",
      value: money(Math.max(r.balanceAfterMinor, 0), c),
      tone: "paid",
    },
    note: null,
    payments: [],
    questions: footer(billing, billing.termsDays).questions,
    paymentInfo: null,
    terms: null,
    generatedAt: formatDateTime(now),
  };
}

export type QuoteInput = {
  organization: string;
  contact: string;
  amountMinor: number;
  currency: string;
  sentOn: string | null;
  note: string | null;
  product: string;
  /** The quote's items; without them the quote is one line named after the product. */
  lines?: { description: string; quantity: number; unit_amount_minor: number }[] | null;
  number?: string | null;
};

/** Days a quote stays valid. */
export const QUOTE_VALID_DAYS = 30;

/** Payment terms on every quote (owner, 2026-11-14): 70% then 30%. */
export const QUOTE_PAYMENT_TERMS =
  "Payment: 70% when you approve the mock-up and design, 30% when you approve the finished system.";

/** The day a quote stops being valid, written out ("17 December 2026"). */
export function quoteValidUntil(sentOn: string | null, now = new Date()): string {
  const issued = (sentOn ?? now.toISOString()).slice(0, 10);
  return fullDay(
    new Date(Date.parse(`${issued}T00:00:00Z`) + QUOTE_VALID_DAYS * 86_400_000).toISOString(),
  );
}

/** A lead's quote: its items, number, date, valid-until date and the payment terms. */
export function quoteDocument(
  q: QuoteInput,
  billing: BillingSettings,
  now = new Date(),
): BillingDocData {
  const issued = q.sentOn ?? now.toISOString().slice(0, 10);
  const lines = q.lines?.length
    ? q.lines.map((l) => ({
        title: l.description,
        details: null,
        quantity: String(l.quantity),
        unit: money(l.unit_amount_minor, q.currency),
        amount: money(BigInt(l.quantity) * BigInt(l.unit_amount_minor), q.currency),
      }))
    : [
        {
          title: q.product,
          details: q.note,
          quantity: "1",
          unit: money(q.amountMinor, q.currency),
          amount: money(q.amountMinor, q.currency),
        },
      ];
  return {
    kind: "quote",
    company: { name: billing.company.name, lines: companyLines(billing) },
    number: q.number ?? `For ${q.organization}`,
    watermark: null,
    meta: [
      { label: "Date", value: fullDay(issued) },
      { label: "Valid until", value: quoteValidUntil(q.sentOn, now) },
    ],
    status: null,
    billTo: { name: q.organization, lines: [q.contact] },
    facts: [],
    highlight: null,
    lines,
    totals: [],
    grand: { label: "TOTAL", value: money(q.amountMinor, q.currency), tone: "primary" },
    note: [q.lines?.length && q.note ? q.note : null, QUOTE_PAYMENT_TERMS]
      .filter(Boolean)
      .join("\n\n"),
    payments: [],
    ...footer(billing, billing.termsDays),
    generatedAt: formatDateTime(now),
  };
}
