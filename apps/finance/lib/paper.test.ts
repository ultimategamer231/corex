// @vitest-environment node
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderBusinessPaper } from "@corex/pdf/business-paper";
import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";
import type { InvoiceDoc, Look, PaperData, QuoteDoc, ReceiptDoc, StatementDoc } from "./document";
import { fileName, paperFor } from "./paper";
import { PAPER_FONTS } from "./paper-fonts";

const look: Look = {
  layout: "classic",
  color: "#2c2f8f",
  invoice_title: "Tax invoice",
  invoice_prefix: "INV-",
  quote_prefix: "QUO-",
  credit_note_prefix: "CN-",
  receipt_prefix: "RCT-",
  invoice_words: "Goods stay ours until they are paid.",
  quote_words: null,
  receipt_words: "Thank you for your business.",
  tax_number: "500 123 456",
  show_quantity: true,
  show_price: true,
  show_tax: true,
};
const paper: PaperData = {
  seller: {
    name: "Mawuli Trading",
    address: "12 Test Street, Monrovia",
    phone: "+231 770 000 000",
    email: "hello@example.com",
    tax_number: null,
    tagline: "Building materials since 1998",
    logo: null,
  },
  buyer: {
    name: "Harbour Kitchen Ọlá Ɔfɔri",
    address: "Broad Street\nMonrovia",
    phone: null,
    email: null,
    tax_number: "77-1",
  },
  look,
  pay: [
    {
      kind: "bank",
      company: "Test Bank",
      holder: "Mawuli Trading",
      number: "001-2233",
      note: null,
    },
    {
      kind: "mobile_money",
      company: "Test Money",
      holder: "Mawuli Trading",
      number: "0770 000 000",
      note: null,
    },
  ],
};
const base = { id: "1", contact: "c", country: "LR", paper };
const line = {
  description: "Cement, 50 kg",
  note: "Delivered to the harbour",
  quantity: 40,
  price: 1250,
  discount: 10,
  tax_name: "GST",
  tax_percent: 12,
  amount: 45_000,
};
const sold: InvoiceDoc = {
  ...base,
  kind: "invoice",
  number: "INV-000012",
  status: "partially_paid",
  void_reason: null,
  date: "2026-12-01",
  due: "2026-12-31",
  reference: "PO 7",
  notes: "Delivery in two days.",
  currency: "USD",
  tax_included: false,
  total: 58_400,
  tax: 5400,
  paid: 20_000,
  credited: 0,
  open: 38_400,
  lines: [
    line,
    {
      ...line,
      description: "Transport",
      note: null,
      quantity: 1,
      price: 8000,
      discount: 0,
      tax_name: null,
      tax_percent: null,
      amount: 8000,
    },
  ],
  taxes: [{ name: "GST", percent: 12, on: 45_000, tax: 5400 }],
  settled: [{ date: "2026-12-10", amount: 20_000, kind: "payment", number: "RCT-000004" }],
  mark: { number: "TX-998", code: "https://example.com/check/TX-998", at: "2026-12-01T10:00:00Z" },
};
// Every document is really printed, with its fonts: that takes seconds on a slow computer.
describe("documents", { timeout: 30_000 }, () => {
  it("writes an invoice with its tax, payment and what is still open", () => {
    const p = paperFor(sold, null);
    expect(p.title).toBe("Tax invoice");
    expect(p.tables[0]?.columns.map((c) => c.label)).toEqual([
      "Item",
      "Quantity",
      "Price",
      "Tax",
      "Amount, USD",
    ]);
    expect(p.tables[0]?.rows[0]).toEqual({
      cells: ["Cement, 50 kg", "40", "12.50", "GST 12%", "450.00"],
      note: "Delivered to the harbour\nLess 10% discount",
    });
    expect(p.totals).toEqual([
      { label: "Before tax", value: "US$530.00" },
      { label: "GST 12% on 450.00", value: "US$54.00" },
      { label: "Total", value: "US$584.00", strong: true },
      { label: "Paid on 10 Dec, RCT-000004", value: "-US$200.00" },
    ]);
    expect(p.box).toEqual({ label: "Still to pay", value: "US$384.00" });
    expect(p.pay?.reference).toContain("INV-000012");
    expect(p.seller.lines).toContain("Tax number 500 123 456");
    expect(p.mark?.lines).toEqual(["TX-998", "1 Dec 2026"]);
    expect(fileName(p)).toBe("INV-000012.pdf");
  });

  it("hides the columns the business does not want (FIN-96)", () => {
    const plain = { ...look, show_quantity: false, show_price: false, show_tax: false };
    const p = paperFor({ ...sold, paper: { ...paper, look: plain } }, null);
    expect(p.tables[0]?.rows[0]?.cells).toEqual(["Cement, 50 kg", "450.00"]);
    // The tax itself always stands in the totals.
    expect(p.totals[1]?.label).toBe("GST 12% on 450.00");
  });

  it("asks for no money on a cancelled or paid invoice", () => {
    const off = paperFor({ ...sold, status: "void", void_reason: "Wrong customer" }, null);
    expect(off).toMatchObject({ box: null, pay: null, stamp: { text: "Cancelled", wrong: true } });
    expect(paperFor({ ...sold, status: "paid", open: 0 }, null).pay).toBeNull();
  });

  it("writes figures the way of the country", () => {
    const p = paperFor({ ...sold, country: "DE", currency: "EUR" }, null);
    expect(p.tables[0]?.rows[0]?.cells[2]).toBe("12,50");
    expect(p.box?.value).toBe("€384,00");
  });

  describe("on paper", () => {
    const quote: QuoteDoc = { ...sold, kind: "quote", number: "QUO-000003", status: "sent" };
    const receipt: ReceiptDoc = {
      ...base,
      kind: "receipt",
      number: "RCT-000004",
      status: "posted",
      void_reason: null,
      date: "2026-12-10",
      method: "mobile_money",
      reference: "TX 5",
      currency: "USD",
      total: 25_000,
      credit: 5000,
      uses: [
        { invoice: "INV-000012", currency: "USD", amount: 20_000, total: 58_400, open: 38_400 },
      ],
    };
    const statement: StatementDoc = {
      ...base,
      kind: "statement",
      from: "2026-01-01",
      to: "2026-12-31",
      rows: Array.from({ length: 45 }, (_x, i) => ({
        currency: "USD",
        line: i,
        date: "2026-02-03",
        source: i % 2 ? "sales_invoice" : "money",
        what: `Invoice INV-${i}`,
        charged: i % 2 ? 1000 : 0,
        paid: i % 2 ? 0 : 500,
        open: 1000 + i,
      })),
    };
    const all = {
      invoice: sold,
      band: {
        ...sold,
        paper: { ...paper, look: { ...look, layout: "band" as const, color: "#e8b21a" } },
      },
      plain: { ...sold, paper: { ...paper, look: { ...look, layout: "plain" as const } } },
      quote,
      receipt,
      statement,
    };
    // One after the other, in this order: an "O" once went missing after an "Ọ" in the document before.
    it.each(Object.entries(all))("prints the %s", async (name, doc) => {
      const pdf = await renderBusinessPaper(paperFor(doc, null), PAPER_FONTS);
      const { text } = await extractText(await getDocumentProxy(new Uint8Array(pdf)), {
        mergePages: true,
      });
      if (process.env.PAPERS_OUT) writeFileSync(join(process.env.PAPERS_OUT, `${name}.pdf`), pdf);
      expect(text).toContain("Harbour Kitchen Ọlá Ɔfɔri");
      if (name === "statement") {
        // The headings are on every page.
        expect(text.match(/Open, USD/g)).toHaveLength(2);
        expect(text).toContain("Page 3 of 3");
      }
      if (name === "invoice") expect(text).toContain("Page 1 of 1");
    });
  });
});
