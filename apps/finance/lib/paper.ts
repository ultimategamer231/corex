// Turns a document of the database into what is printed (packages/pdf) and shown on the screen:
// every word and figure written out, so paper and screen always say the same.
import type { BusinessPaper, PaperTable } from "@corex/pdf/business-paper";
import { qrPath } from "@corex/product/qr";
import { words } from "@/words";
import type {
  CreditNoteDoc,
  InvoiceDoc,
  OrderDoc,
  PaperData,
  QuoteDoc,
  ReceiptDoc,
  SalesDocument,
  StatementDoc,
} from "./document";
import { type Show, showFor } from "./show";

const W = words.papers;
type Fact = [label: string, value: string];
type Part = Pick<
  BusinessPaper,
  "title" | "number" | "stamp" | "facts" | "tables" | "totals" | "box"
> &
  Partial<Pick<BusinessPaper, "size" | "pay" | "mark" | "words">> & { buyer?: string };

const full = (values: (string | null | undefined)[]) =>
  values.filter((v): v is string => Boolean(v?.trim()));
type WithLines = InvoiceDoc | QuoteDoc | CreditNoteDoc | OrderDoc;
function itemTable(doc: WithLines, show: Show): PaperTable {
  // A supplier has to know how many, and at which price.
  const look = {
    ...doc.paper.look,
    ...(doc.kind === "order" ? { show_quantity: true, show_price: true } : {}),
  };
  const price = look.show_price && doc.kind !== "credit_note";
  const taxed = look.show_tax && doc.taxes.length > 0;
  const amount = (minor: number) => show.amount(minor, doc.currency);
  return {
    columns: [
      { label: W.item, width: 5 },
      ...(look.show_quantity ? [{ label: W.quantity, numeric: true, width: 1.2 }] : []),
      ...(price ? [{ label: W.price, numeric: true, width: 1.7 }] : []),
      ...(taxed ? [{ label: W.tax, numeric: true, width: 1.6 }] : []),
      { label: `${W.amount}, ${doc.currency}`, numeric: true, width: 1.9 },
    ],
    rows: doc.lines.map((l) => ({
      cells: [
        l.description,
        ...(look.show_quantity ? [l.quantity === null ? "" : show.figure(l.quantity)] : []),
        ...(price ? [amount(l.price ?? 0)] : []),
        ...(taxed
          ? [l.tax_name ? `${l.tax_name} ${W.percent(show.figure(l.tax_percent ?? 0))}` : ""]
          : []),
        amount(l.amount),
      ],
      note:
        full([l.note, l.discount ? W.discount(show.figure(l.discount)) : null]).join("\n") || null,
    })),
  };
}

function taxTotals(doc: WithLines, show: Show) {
  const money = (minor: number) => show.money(minor, doc.currency);
  const taxes = doc.taxes.map((t) => ({
    label: doc.tax_included
      ? W.taxIn(t.name, show.figure(t.percent))
      : W.taxOn(t.name, show.figure(t.percent), show.amount(t.on, doc.currency)),
    value: money(t.tax),
  }));
  const total = { label: W.total, value: money(doc.total), strong: true };
  if (taxes.length === 0) return [total];
  return doc.tax_included
    ? [total, ...taxes]
    : [{ label: W.net, value: money(doc.total - doc.tax) }, ...taxes, total];
}

function invoice(doc: InvoiceDoc, show: Show): Part {
  const money = (minor: number) => show.money(minor, doc.currency);
  const less = (minor: number) => `-${money(minor)}`;
  const cancelled = doc.status === "void";
  const payments = doc.settled.filter((s) => s.kind !== "credit_note");
  const settled =
    payments.length > 4
      ? [{ label: W.payments(payments.length), value: less(doc.paid) }]
      : payments.map((p) => ({
          label: p.number
            ? W.paidOn(show.shortDay(p.date), p.number)
            : W.creditOn(show.shortDay(p.date)),
          value: less(p.amount),
        }));
  const credited = doc.settled
    .filter((s) => s.kind === "credit_note")
    .map((c) => ({
      label: W.creditedOn(show.shortDay(c.date), c.number ?? ""),
      value: less(c.amount),
    }));
  return {
    title: doc.paper.look.invoice_title,
    number: doc.number,
    stamp: cancelled
      ? { text: W.cancelled, wrong: true, reason: doc.void_reason }
      : doc.status === "draft"
        ? { text: W.draft, wrong: false }
        : doc.status === "paid" && doc.total > 0
          ? { text: W.paid, wrong: false }
          : null,
    facts: [
      ...(doc.date ? [[W.date, show.day(doc.date)] as Fact] : []),
      ...(doc.due ? [[W.due, show.day(doc.due)] as Fact] : []),
      ...(doc.reference ? [[W.reference, doc.reference] as Fact] : []),
    ],
    tables: [itemTable(doc, show)],
    totals: [...taxTotals(doc, show), ...settled, ...credited],
    box: cancelled ? null : { label: W.stillOpen, value: money(doc.open) },
    pay: doc.open > 0 && !cancelled ? payBox(doc.paper, W.payWith(doc.number ?? "")) : null,
    mark: doc.mark
      ? {
          title: W.taxOffice,
          lines: [doc.mark.number, show.day(doc.mark.at)],
          code: doc.mark.code ? qrPath(doc.mark.code) : null,
        }
      : null,
    words: full([doc.notes, doc.paper.look.invoice_words]),
  };
}

function quote(doc: QuoteDoc, show: Show): Part {
  return {
    title: W.quote,
    number: doc.number,
    stamp:
      doc.status === "sent"
        ? null
        : { text: W[doc.status], wrong: doc.status === "declined", reason: null },
    facts: [
      ...(doc.date ? [[W.date, show.day(doc.date)] as Fact] : []),
      ...(doc.due ? [[W.validUntil, show.day(doc.due)] as Fact] : []),
      ...(doc.reference ? [[W.reference, doc.reference] as Fact] : []),
    ],
    tables: [itemTable(doc, show)],
    totals: taxTotals(doc, show).filter((t) => !("strong" in t) || doc.tax_included),
    box: { label: W.total, value: show.money(doc.total, doc.currency) },
    words: full([doc.notes, doc.paper.look.quote_words]),
  };
}

function order(doc: OrderDoc, show: Show): Part {
  const over = doc.status === "cancelled";
  return {
    title: W.order,
    number: doc.number,
    buyer: W.to,
    stamp: over
      ? { text: W.cancelled, wrong: true, reason: doc.end_reason }
      : doc.status === "draft"
        ? { text: W.draft, wrong: false }
        : null,
    facts: [
      [W.date, show.day(doc.date)],
      ...(doc.due ? [[W.deliverBy, show.day(doc.due)] as Fact] : []),
    ],
    tables: [itemTable(doc, show)],
    totals: taxTotals(doc, show).filter((t) => !("strong" in t) || doc.tax_included),
    box: { label: W.total, value: show.money(doc.total, doc.currency) },
    words: full([doc.notes]),
  };
}

function creditNote(doc: CreditNoteDoc, show: Show): Part {
  return {
    title: W.credit_note,
    number: doc.number,
    stamp:
      doc.status === "void" ? { text: W.cancelled, wrong: true, reason: doc.void_reason } : null,
    facts: [
      [W.date, show.day(doc.date)],
      [W.forInvoice, doc.invoice],
      [W.reason, doc.reason],
    ],
    tables: [itemTable(doc, show)],
    totals: [
      ...taxTotals(doc, show).filter((t) => !("strong" in t) || doc.tax_included),
      ...(doc.credit > 0
        ? [{ label: W.asCredit, value: show.money(doc.credit, doc.currency) }]
        : []),
    ],
    box: { label: W.credited, value: show.money(doc.total, doc.currency) },
  };
}

function receipt(doc: ReceiptDoc, show: Show): Part {
  const used = doc.uses.length > 0;
  return {
    size: "A5",
    title: W.receipt,
    number: doc.number,
    buyer: W.from,
    stamp:
      doc.status === "void" ? { text: W.cancelled, wrong: true, reason: doc.void_reason } : null,
    facts: [
      [W.date, show.day(doc.date)],
      [W.method, W.methods[doc.method]],
      ...(doc.reference ? [[W.payReference, doc.reference] as Fact] : []),
    ],
    tables: used
      ? [
          {
            columns: [
              { label: W.invoice, width: 2 },
              { label: W.amount, numeric: true, width: 2 },
              { label: W.stillOpen, numeric: true, width: 2 },
            ],
            rows: doc.uses.map((u) => ({
              cells: [u.invoice, show.money(u.amount, u.currency), show.money(u.open, u.currency)],
            })),
          },
        ]
      : [],
    totals:
      doc.credit > 0
        ? [{ label: used ? W.asCredit : W.deposit, value: show.money(doc.credit, doc.currency) }]
        : [],
    box: { label: W.received, value: show.money(doc.total, doc.currency) },
    words: full([doc.paper.look.receipt_words]),
  };
}

/** What a line of a statement is, for the customer. */
export function statementLine(source: string | null, what: string | null): string {
  const kind = source && source in W.sources ? W.sources[source as keyof typeof W.sources] : null;
  if (!what) return kind ?? "";
  return kind && !what.startsWith(kind) ? `${kind}: ${what}` : what;
}

function statement(doc: StatementDoc, show: Show): Part {
  const currencies = [...new Set(doc.rows.map((r) => r.currency))];
  const ends = currencies.map((c) => ({
    currency: c,
    open: doc.rows.filter((r) => r.currency === c).at(-1)?.open ?? 0,
  }));
  const [only] = ends;
  const owes = ends.some((e) => e.open > 0);
  return {
    title: W.statement,
    number: null,
    stamp: null,
    facts: [[W.period, W.days(show.day(doc.from), show.day(doc.to))]],
    tables: currencies.map((currency) => {
      const amount = (minor: number) => (minor ? show.amount(minor, currency) : "");
      const lines = doc.rows.filter((r) => r.currency === currency);
      return {
        title: currencies.length > 1 ? currency : undefined,
        columns: [
          { label: W.day, width: 1.5 },
          { label: W.what, width: 4 },
          { label: W.charged, numeric: true, width: 1.7 },
          { label: W.paidColumn, numeric: true, width: 1.7 },
          { label: `${W.open}, ${currency}`, numeric: true, width: 1.7 },
        ],
        rows: lines.map((r) =>
          r.line === 0
            ? { cells: [show.day(r.date), W.before, "", "", show.amount(r.open, currency)] }
            : {
                cells: [
                  show.day(r.date),
                  statementLine(r.source, r.what),
                  amount(r.charged),
                  amount(r.paid),
                  show.amount(r.open, currency),
                ],
              },
        ),
        foot:
          currencies.length > 1
            ? ["", W.now, "", "", show.amount(lines.at(-1)?.open ?? 0, currency)]
            : undefined,
      };
    }),
    totals: [],
    box:
      only && ends.length === 1
        ? { label: W.now, value: show.money(only.open, only.currency) }
        : null,
    pay: owes ? payBox(doc.paper, W.payName) : null,
    words: doc.rows.length === 0 ? [W.nothing] : [],
  };
}

function payBox(paper: PaperData, reference: string): BusinessPaper["pay"] {
  if (paper.pay.length === 0) return null;
  return {
    title: W.pay,
    ways: paper.pay.map((p) => ({
      title: p.company,
      lines: full([p.number, p.holder, p.note]),
    })),
    reference,
  };
}

function partOf(doc: SalesDocument | OrderDoc, show: Show): Part {
  switch (doc.kind) {
    case "order":
      return order(doc, show);
    case "invoice":
      return invoice(doc, show);
    case "quote":
      return quote(doc, show);
    case "credit_note":
      return creditNote(doc, show);
    case "receipt":
      return receipt(doc, show);
    case "statement":
      return statement(doc, show);
  }
}

/** The document, ready to print. `logo` is the picture itself, as a data address. */
export function paperFor(doc: SalesDocument | OrderDoc, logo: string | null): BusinessPaper {
  const { seller, buyer, look } = doc.paper;
  const { buyer: label, ...part } = partOf(doc, showFor(doc.country));
  return {
    size: "A4",
    pay: null,
    mark: null,
    words: [],
    ...part,
    layout: look.layout,
    color: look.color,
    logo,
    seller: {
      name: seller.name,
      lines: full([
        seller.address,
        full([seller.phone, seller.email]).join("  ·  "),
        seller.tagline,
        look.tax_number && W.taxNumber(look.tax_number),
      ]),
    },
    buyer: {
      label: label ?? W.for,
      name: buyer.name,
      lines: full([
        buyer.address,
        full([buyer.phone, buyer.email]).join("  ·  "),
        buyer.tax_number && W.taxNumber(buyer.tax_number),
      ]),
    },
    foot: full([seller.name, [part.title, part.number].filter(Boolean).join(" ")]).join("  ·  "),
    page: W.page,
  };
}

/** What the file is called: "INV-000012.pdf". */
export const fileName = (paper: Pick<BusinessPaper, "title" | "number" | "buyer">) =>
  `${paper.number ?? `${paper.title} ${paper.buyer.name}`}.pdf`;
