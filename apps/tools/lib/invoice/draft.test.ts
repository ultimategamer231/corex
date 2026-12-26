import { describe, expect, it } from "vitest";
import { isDay } from "../saved-text";
import {
  amountOf,
  copyInvoice,
  emptyInvoice,
  emptyReceipt,
  freeNumber,
  habitsAfter,
  type InvoicePaper,
  isOnlyOffered,
  isSame,
  isUntouched,
  newInvoice,
  newItem,
  newReceipt,
  nextNumber,
  type Paper,
  readBusiness,
  readHabits,
  readOpenInvoice,
  readPaper,
  readStyle,
  receiptAgain,
  receiptFor,
  type ReceiptPaper,
  receiptSums,
  searchPapers,
  stillToPay,
  styleAfter,
} from "./draft";
import { usualInvoice, usualReceipt } from "./samples";

const style = readStyle(undefined);
const { logo: _logo, ...business } = readBusiness({ name: "Golden Thread Tailoring" });
const invoice = (
  part: Partial<InvoicePaper["content"]> = {},
  id = "invoice-0024",
): InvoicePaper => ({
  id,
  kind: "invoice",
  saved: 1000,
  business,
  style,
  content: {
    ...emptyInvoice(),
    number: "0024",
    date: "2026-12-28",
    customer: "Riverside Learning Center",
    details: "Paynesville",
    items: [{ name: "School uniform", quantity: "40", price: "12.50" }],
    deposit: "100",
    ...part,
  },
});
const receipt = (
  part: Partial<ReceiptPaper["content"]>,
  id: string,
  saved = 2000,
): ReceiptPaper => ({
  id,
  kind: "receipt",
  saved,
  business,
  style,
  content: { ...emptyReceipt(), ...part },
});
const now = { last: "0016", today: "2027-01-08", receivedBy: "Comfort Gaye" };

describe("TOOL-13: an invoice becomes a receipt", () => {
  it("names the invoice and takes what is still to pay", () => {
    expect(receiptFor(invoice(), { papers: [invoice()], ...now })).toEqual({
      number: "0017",
      date: "2027-01-08",
      currency: "USD",
      from: "Riverside Learning Center",
      details: "Paynesville",
      lines: [],
      amount: "400.00",
      reason: "Invoice 0024",
      way: "Cash",
      reference: "",
      receivedBy: "Comfort Gaye",
      left: "",
      invoice: { id: "invoice-0024", due: "40000", currency: "USD" as const },
    });
  });

  it("uses the title that stands on the paper", () => {
    const quotation = { ...invoice(), style: { ...style, titles: { invoice: "Bill" } } };
    expect(receiptFor(quotation, { papers: [], ...now }).reason).toBe("Bill 0024");
  });

  it("counts earlier receipts, and leaves out other invoices and other money", () => {
    const pays = { id: "invoice-0024", due: "40000", currency: "USD" as const };
    const papers: Paper[] = [
      invoice(),
      receipt({ amount: "150", invoice: pays }, "receipt-1"),
      receipt({ amount: "50.50", invoice: pays }, "receipt-2"),
      receipt(
        { amount: "9", invoice: { id: "invoice-0023", due: "900", currency: "USD" as const } },
        "receipt-3",
      ),
      receipt({ amount: "900", currency: "LRD", invoice: pays }, "receipt-4"),
      receipt({ amount: "77" }, "receipt-5"),
    ];
    expect(stillToPay(invoice(), papers)).toBe(19950n);
    expect(stillToPay(invoice(), papers, "receipt-1")).toBe(34950n);
    const next = receiptFor(invoice(), { papers, ...now });
    expect(next.amount).toBe("199.50");
    expect(receiptSums(next)).toEqual({ amount: 19950n, left: 0n, troubles: [] });
    expect(receiptSums({ ...next, amount: "100" }).left).toBe(9950n);
    // More than was due: money to give back.
    expect(receiptSums({ ...next, amount: "200" }).left).toBe(-50n);
  });

  it("does not subtract Liberian from US dollars", () => {
    const paid = {
      ...receiptFor(invoice(), { papers: [], ...now }),
      currency: "LRD" as const,
      amount: "74,000",
    };
    expect(receiptSums(paid)).toEqual({ amount: 7_400_000n, left: null, troubles: [] });
    expect(receiptSums({ ...paid, left: "0" }).left).toBe(0n);
  });

  it("leaves the amount open when nothing is to pay", () => {
    const paid = invoice({ deposit: "500" });
    const next = receiptFor(paid, { papers: [], ...now });
    expect(next.amount).toBe("");
    expect(receiptSums(next).troubles).toEqual([{ at: "amount", why: "empty" }]);
  });
});

describe("a receipt of its own", () => {
  it("says what is left only when it was typed", () => {
    expect(receiptSums({ ...emptyReceipt(), amount: "5" })).toEqual({
      amount: 500n,
      left: null,
      troubles: [],
    });
    expect(receiptSums({ ...emptyReceipt(), amount: "0", left: "x" }).troubles).toEqual([
      { at: "amount", why: "zero" },
      { at: "left", why: "not-a-number" },
    ]);
  });
});

describe("numbers count up", () => {
  it("keeps the way the person writes them", () => {
    for (const [last, next] of [
      ["", "0001"],
      ["0024", "0025"],
      ["0999", "1000"],
      ["9999", "10000"],
      ["INV-2026-099", "INV-2026-100"],
      ["24/B", "25/B"],
      ["001/2026", "002/2026"],
      ["INV 7 - 2026", "INV 8 - 2026"],
      ["2026", "2027"],
      ["GOLDEN-THREAD-INV-2026-9", "GOLDEN-THREAD-INV-202610"],
      ["Mary", "Mary 2"],
    ] as const)
      expect(nextNumber(last), last).toBe(next);
  });

  it("skips numbers that are used, and never goes back after a delete", () => {
    const papers = [invoice(), invoice({ number: "0025" }, "invoice-0025")];
    expect(freeNumber(papers, "invoice", "0023")).toBe("0026");
    expect(freeNumber([], "invoice", "0031")).toBe("0032");
    expect(freeNumber(papers, "receipt", "")).toBe("0001");
    // Without a counter, such as after a backup, the newest document says it.
    expect(freeNumber(papers, "invoice", "")).toBe("0026");
  });
});

describe("the list", () => {
  const papers = [
    invoice({ date: "2026-12-11", customer: "Grace Beauty Salon", number: "0022" }, "invoice-0022"),
    invoice(),
    receipt(
      {
        date: "2026-12-22",
        from: "José Mulbah",
        number: "0016",
        amount: "14,500",
        currency: "LRD",
      },
      "receipt-0016",
    ),
  ];
  const found = (typed: string) => searchPapers(papers, typed).map((p) => p.content.number);

  it("shows the newest first and finds names and numbers", () => {
    expect(found("")).toEqual(["0024", "0016", "0022"]);
    expect(found("jose")).toEqual(["0016"]);
    expect(found("invoice 0022")).toEqual(["0022"]);
    expect(found("salon grace")).toEqual(["0022"]);
    expect(found("nobody")).toEqual([]);
  });

  it("shows the total of an invoice and the amount of a receipt", () => {
    expect(papers.map(amountOf)).toEqual(["US$500.00", "US$500.00", "L$14,500.00"]);
  });
});

describe("the look", () => {
  it("keeps every title it knows, whatever else is there", () => {
    const titles = { invoice: "Quotation", total: 5, newerTitle: "x", notes: "n".repeat(99) };
    expect(readStyle({ look: "bold", titles }).titles).toEqual({
      invoice: "Quotation",
      notes: "n".repeat(40),
    });
  });
});

describe("saved work opens whatever is in it", () => {
  it("makes old or odd work fit for the form", () => {
    for (const odd of [
      undefined,
      null,
      5,
      "x",
      [],
      { content: 5 },
      { id: 5, content: { items: 7 } },
    ]) {
      const { id, content } = readOpenInvoice(odd);
      expect(id).toBe("");
      expect(content.items).toEqual([newItem()]);
      expect(content.currency).toBe("USD");
    }
    const { content } = readOpenInvoice({
      id: "invoice-0024",
      content: {
        date: "2026-02-30",
        currency: "EUR",
        customer: "x".repeat(500),
        items: Array.from({ length: 500 }, () => ({ name: "a", price: 5 })),
        tax: "no",
      },
    });
    expect(content.date).toBe("");
    expect(content.currency).toBe("USD");
    expect(content.customer).toHaveLength(80);
    expect(content.items).toHaveLength(100);
    expect(content.items[0]).toEqual({ name: "a", quantity: "", price: "" });
    expect(content.tax).toEqual({ name: "", rate: "" });
  });

  it("knows a real document from anything else", () => {
    expect(readPaper(invoice())).toEqual(invoice());
    for (const wrong of [
      null,
      {},
      { ...invoice(), id: "../x" },
      { ...invoice(), kind: "cheque" },
      { ...invoice(), saved: "yesterday" },
      { ...invoice(), content: "text" },
    ])
      expect(readPaper(wrong)).toBeNull();
    const extra = readPaper({
      ...invoice(),
      script: "<script>",
      content: { ...invoice().content, x: 1 },
    });
    expect(extra).toEqual(invoice());
  });

  it("knows real days", () => {
    expect(["2026-12-28", "2028-02-29"].every(isDay)).toBe(true);
    expect(["2026-02-29", "2026-13-01", "28-12-2026", "", "2026-1-1"].some(isDay)).toBe(false);
  });
});

describe("starting and keeping documents", () => {
  const paper = usualInvoice;
  const habits = readHabits({ invoice: "0024", receipt: "0016", receivedBy: "Comfort Gaye" });

  it("starts with the next number, today and the answers that stay", () => {
    const own = { ...habits, currency: "LRD" as const, tax: { name: "GST", rate: "10" } };
    const next = newInvoice([paper], own, "2026-12-30");
    expect(next).toMatchObject({ number: "0025", date: "2026-12-30", currency: "LRD" });
    expect(next.tax).toEqual({ name: "GST", rate: "10" });
    expect(isUntouched({ kind: "invoice", content: next })).toBe(true);
    const receipt = newReceipt([], habits, "2026-12-30");
    expect(receipt).toMatchObject({ number: "0017", receivedBy: "Comfort Gaye", way: "Cash" });
    expect(isUntouched({ kind: "receipt", content: receipt })).toBe(true);
  });

  it("knows when something was typed", () => {
    for (const change of [
      { customer: "Grace" },
      { notes: "x" },
      { deposit: "1" },
      { items: [{ name: "", quantity: "1", price: "5" }] },
      { lines: [{ name: "Order number", value: "7" }] },
    ])
      expect(isUntouched({ kind: "invoice", content: { ...emptyInvoice(), ...change } })).toBe(
        false,
      );
  });

  it("copies an invoice for another day, without its old dates and deposit", () => {
    const copy = copyInvoice(paper, [paper], habits, "2027-02-01");
    expect(copy).toEqual({
      ...paper.content,
      number: "0025",
      date: "2027-02-01",
      due: "",
      deposit: "",
    });
  });

  it("counts on from a new document, and an old one that is changed counts nothing back", () => {
    const numbered = (number: string) => ({ ...paper, content: { ...paper.content, number } });
    expect(habitsAfter(habits, numbered("0025"), undefined).invoice).toBe("0025");
    expect(habitsAfter(habits, numbered("0003"), numbered("0003")).invoice).toBe("0024");
    // The newest one gets another number: the next one counts on from there.
    expect(habitsAfter(habits, numbered("0105"), numbered("0024")).invoice).toBe("0105");
    expect(habitsAfter(habits, usualReceipt, undefined)).toMatchObject({
      invoice: "0024",
      receipt: "0017",
      receivedBy: "Comfort Gaye",
    });
  });

  it("does not write the next invoice in the currency a receipt was paid in (TOOL-10)", () => {
    const usd = { ...habits, currency: "USD" as const };
    const paid = receipt(
      { currency: "LRD", invoice: { id: "invoice-0024", due: "5", currency: "USD" } },
      "receipt-1",
    );
    const after = habitsAfter(usd, paid, undefined);
    expect(newInvoice([], after, "2026-12-30").currency).toBe("USD");
    expect(newReceipt([], after, "2026-12-30").currency).toBe("USD");
    // Receipts without an invoice remember their own currency.
    const alone = habitsAfter(usd, receipt({ currency: "LRD" }, "receipt-2"), undefined);
    expect(newInvoice([], alone, "2026-12-30").currency).toBe("USD");
    expect(newReceipt([], alone, "2026-12-30").currency).toBe("LRD");
  });

  it("does not count a receipt that was only offered, and goes on with a begun one", () => {
    const from = invoice();
    const offer = (papers: Paper[] = []) =>
      receiptFor(from, { papers, last: "", today: "2026-12-30", receivedBy: "" });
    const open = (part: Partial<ReceiptPaper["content"]>, id = "") =>
      receipt({ ...offer(), ...part }, id);
    expect(isOnlyOffered(open({}))).toBe(true);
    for (const typed of [{ amount: "150" }, { reference: "MM 1" }, { way: "Cheque" }])
      expect(isOnlyOffered(open(typed)), JSON.stringify(typed)).toBe(false);
    expect(isOnlyOffered(open({}, "receipt-1"))).toBe(false);
    expect(isOnlyOffered(from)).toBe(false);

    const begun = { ...offer(), amount: "150", way: "Cheque", from: "Old name" };
    expect(receiptAgain(begun, offer())).toEqual({ ...offer(), amount: "150", way: "Cheque" });
    // The invoice was corrected since: its new amount counts.
    const dearer = { ...from, content: { ...from.content, deposit: "0" } };
    const offered = receiptFor(dearer, {
      papers: [],
      last: "",
      today: "2026-12-30",
      receivedBy: "",
    });
    expect(receiptAgain(begun, offered)).toMatchObject({ amount: "500.00", way: "Cheque" });
  });

  it("takes over only what was changed on an old document (TOOL-18)", () => {
    const now = {
      ...style,
      look: "bold" as const,
      titles: { item: "Work", receivedBy: "Cashier" },
    };
    const old = {
      ...style,
      look: "letterhead" as const,
      titles: { item: "Item sold", price: "Rate" },
    };
    expect(styleAfter(now, old, { ...old, color: "#14532d" })).toEqual({
      ...now,
      color: "#14532d",
    });
    const renamed = { ...old, titles: { item: "Product" } };
    expect(
      styleAfter({ ...now, titles: { ...now.titles, price: "Rate" } }, old, renamed).titles,
    ).toEqual({
      item: "Product",
      receivedBy: "Cashier",
    });
  });

  it("sees whether an open document was changed since it was saved", () => {
    expect(isSame(paper, { ...paper, saved: 99 })).toBe(true);
    expect(isSame(paper, { ...paper, content: { ...paper.content, notes: "" } })).toBe(false);
  });

  it("keeps the person's own lines, four at most", () => {
    const lines = Array.from({ length: 9 }, () => ({ name: "Order number", value: "A-118" }));
    const read = readPaper({ ...paper, content: { ...paper.content, lines } });
    expect(read?.content.lines).toHaveLength(4);
    const { lines: _none, ...older } = paper.content;
    expect(readPaper({ ...paper, content: older })?.content.lines).toEqual([]);
  });
});
