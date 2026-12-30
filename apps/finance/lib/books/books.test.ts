// The copy of the books on a device. That every figure is the one of the server is tested with whole
// businesses in packages/db/test/finance-helpers.ts (checkCopy); here is what only a device does.
import { describe, expect, it } from "vitest";
import { type Answer, type Docs, EMPTY, joinDocs, type Month, readAnswer, shareOf } from "./copy";
import type { Waiting } from "./device";
import { figures, WAITING_NO } from "./figures";
import { entryFrom, entryNumber, monthOfJournal, movesOf } from "./journal";
import type { Lists } from "./lists";
import { searchBooks } from "./search";
import type { Books } from "./shelf";
import { addSums, noSums, type Sums } from "./sums";
import { waitingWork } from "./waiting";

const INVOICE = "00000000-0000-4000-8000-000000000001";
const KOLLIE = "00000000-0000-4000-8000-000000000002";
const answer = (entries: Answer["entries"], docs: Answer["docs"] = []): Answer => ({
  last: 99,
  business: { currency: "USD", kind: "shop", first_month: 1, basis: "billed", start: "2026-11-01" },
  accounts: [
    ["cash", "1001", "Cash box", "asset", "money", null, "USD"],
    ["owed", "1200", "Customers who owe us", "asset", "owed_to_us", "customers"],
    ["tax", "2200", "Tax collected", "liability", "tax", "tax_collected"],
    ["credit", "2300", "Credit of customers", "liability", "we_owe", "customer_credit"],
    ["kept", "3100", "Kept profit", "equity", "owner", "kept_profit"],
    ["sales", "4000", "Sales", "income", "sales", "sales"],
    ["rent", "6100", "Rent", "cost", "running", null],
  ],
  rates: [],
  docs,
  entries,
});
const [CASH, OWED, , , , SALES, RENT] = [0, 1, 2, 3, 4, 5, 6] as const;
const FIRST = answer(
  [
    // Rent of 5.00 from the cash box.
    [
      1,
      "2026-11-10",
      "normal",
      "money",
      "Rent",
      [
        [RENT, 500, 0],
        [CASH, -500, 0],
      ],
      { c: [["daily", RENT, -500]] },
    ],
    // An invoice of 3.00 counts at once on invoice basis, and when it is paid on paid basis.
    [
      2,
      "2026-11-20",
      "normal",
      "sales_invoice",
      null,
      [
        [OWED, 300, 0, null, null, INVOICE, KOLLIE],
        [SALES, -300, 1],
      ],
      { s: [[KOLLIE, null, null, 300]], q: [] },
    ],
  ],
  [[INVOICE, "invoice", "7", KOLLIE, null, "2026-11-20", "2026-12-20", "USD", 300, "issued"]],
);
const SECOND = answer(
  [
    [
      3,
      "2026-12-05",
      "normal",
      "money",
      null,
      [
        [CASH, 100, 0],
        [OWED, -100, 0, null, null, INVOICE, KOLLIE],
      ],
      { p: [[SALES, -100, 1]], c: [["daily", OWED, 100]] },
    ],
    // Arrived late, for a month before.
    [
      4,
      "2026-11-25",
      "normal",
      "money",
      null,
      [
        [CASH, 70, 0],
        [SALES, -70, 0],
      ],
      { c: [["daily", SALES, 70]], s: [[null, null, null, 70]] },
    ],
  ],
  [
    [
      INVOICE,
      "invoice",
      "7",
      KOLLIE,
      null,
      "2026-11-20",
      "2026-12-20",
      "USD",
      300,
      "partially_paid",
    ],
  ],
);

function keep(...answers: Answer[]) {
  let book = EMPTY;
  const months = new Map<string, Month>();
  const sums = new Map<string, Sums>();
  const docs = new Map<string, Docs>();
  for (const a of answers) {
    const next = readAnswer(book, a);
    book = next.overview;
    for (const [m, e] of next.months) months.set(m, [...(months.get(m) ?? []), ...e]);
    for (const [m, s] of next.sums) {
      const all = sums.get(m) ?? noSums();
      addSums(all, s);
      sums.set(m, all);
    }
    for (const [m, d] of next.docs) docs.set(m, joinDocs(docs.get(m) ?? {}, d));
  }
  return { book, months, sums, docs };
}
const lists = {
  main: "USD",
  rates: [],
  contacts: [{ id: KOLLIE, name: "Kollie", type: "customer" }],
  items: [],
  me: { id: "me", name: "Fatu", roles: ["accountant"], sell: true, buy: true },
  selling: {
    open: [{ id: INVOICE, contact: KOLLIE, name: "7", currency: "USD", open: 200, due: "" }],
  },
} as unknown as Lists;
function shelf(waiting: Waiting[] = [], ...answers: Answer[]): Books & { read: string[] } {
  const { book, months, sums, docs } = keep(...(answers.length > 0 ? answers : [FIRST, SECOND]));
  const read: string[] = [];
  const work = waitingWork(waiting, lists, book);
  return {
    book,
    read,
    waits: work.count,
    has: figures({
      book,
      month: (m) => {
        read.push(m);
        return Promise.resolve(months.get(m) ?? []);
      },
      sums: (m) => Promise.resolve(sums.get(m) ?? noSums()),
      docs: (m) => Promise.resolve(docs.get(m) ?? {}),
      contacts: new Map([[KOLLIE, "Kollie"]]),
      items: new Map(),
      waiting: work,
    }),
  };
}
const work = (seq: number, kind: Waiting["kind"], data: object, about: object): Waiting =>
  ({ id: `work-${seq}`, seq, kind, data, about }) as unknown as Waiting;
const paid = work(
  1,
  "payment",
  { date: "2026-12-30", contact: KOLLIE, uses: [{ invoice: INVOICE, amount: 200 }] },
  { total: 250, currency: "USD", place: "cash", moves: 250 },
);
const sold = work(
  2,
  "invoice",
  {
    date: "2026-12-30",
    due: "2027-01-29",
    contact: KOLLIE,
    number: 8,
    lines: [{ item: "rice" }],
  },
  { total: 110, currency: "USD", finish: true, profit: [["sales", -100]] },
);
const NOVEMBER = { from: "2026-11-01", to: "2026-11-30" };
const DECEMBER = { from: "2026-12-01", to: "2026-12-31" };

describe("the copy of the books on a device", () => {
  it("gives the profit of whole months without reading their entries, on both bases", async () => {
    const { has, read } = shelf();
    expect([...(await has.profitAndLoss(NOVEMBER, "billed"))]).toEqual([
      ["rent", 500],
      ["sales", 370],
    ]);
    expect((await has.profitAndLoss(NOVEMBER, "paid")).get("sales")).toBe(70);
    expect((await has.profitAndLoss(DECEMBER, "paid")).get("sales")).toBe(100);
    expect(read).toEqual([]);
    const cut = await has.profitAndLoss({ from: "2026-11-15", to: "2026-12-31" }, "billed");
    expect(cut.get("rent")).toBeUndefined();
    expect(read).toEqual(["2026-11"]);
  });

  it("changes nothing when an answer arrives twice, and notices a missing entry", () => {
    expect(keep(FIRST, FIRST, SECOND)).toEqual(keep(FIRST, SECOND));
    expect(() => readAnswer(EMPTY, SECOND)).toThrow("Entry 1 is missing");
  });

  it("knows how much of the books is here", () => {
    const { book } = keep({ ...FIRST, last: FIRST.entries.length * 10 });
    expect(shareOf(book)).toBe(10);
    expect(shareOf({ last: 49_999, of: 50_000 })).toBe(99);
    expect(shareOf({ last: 50_000, of: 50_000 })).toBe(100);
  });
});

describe("work that waits on this device", () => {
  it("counts in the reports with both sides equal, and closes the invoice it pays", async () => {
    const { has, waits } = shelf([paid, sold]);
    expect(waits).toBe(2);
    const balances = await has.balancesOn("2026-12-31");
    expect([...balances.values()].reduce((a, b) => a + b, 0)).toBe(0);
    // 5.00 less, 0.70, 1.00 and 2.50 more.
    expect(balances.get("cash")).toBe(-80);
    expect(balances.get("credit")).toBe(-50);
    expect(balances.get("tax")).toBe(-10);
    expect(await has.openOn("2026-12-31", "customer")).toMatchObject([
      { document_id: "work-2", contact: "Kollie", open_minor: 110, late: 0 },
    ]);
    expect((await has.profitAndLoss(DECEMBER, "billed")).get("sales")).toBe(100);
    expect(await has.salesBy(DECEMBER, "billed", "contact")).toEqual([
      { id: KOLLIE, name: "Kollie", quantity: null, amount: 100 },
    ]);
  });

  it("is not in the journal, and leaves out what no rate can value", async () => {
    const { has } = shelf([paid]);
    const december = await monthOfJournal(has, "2026-12");
    expect(december.map((e) => e.no)).toEqual([3]);
    expect((await has.entries(DECEMBER)).some((e) => e.no >= WAITING_NO)).toBe(true);
    const foreign = work(
      3,
      "money",
      { date: "2026-12-30" },
      { total: 5, currency: "LRD", place: "cash", moves: -5, profit: [["rent", 5]], side: "out" },
    );
    expect(shelf([foreign]).waits).toBe(0);
  });
});

describe("the journal and the documents on a device", () => {
  it("finds an entry by its number and names both sides", async () => {
    const { has, book } = shelf();
    const found = await entryNumber(has, book, 2);
    expect(found && entryFrom(found, book, has)).toMatchObject({
      number: 2,
      what: "Kollie",
      document: `/invoices/${INVOICE}`,
      amount: 300,
      lines: [
        { account: "Customers who owe us", debit: 300, credit: 0 },
        { account: "Sales", debit: 0, credit: 300 },
      ],
    });
    expect(await entryNumber(has, book, 99)).toBeNull();
    // The newest day first, whenever it arrived.
    expect((await monthOfJournal(has, "2026-11")).map((e) => e.no)).toEqual([4, 2, 1]);
  });

  it("shows what happened to an invoice, also what waits", async () => {
    const { has } = shelf([paid]);
    const [doc] = await has.documents("customer");
    expect(doc && (await movesOf(has, doc)).map((m) => [m.date, m.minor, m.open])).toEqual([
      ["2026-11-20", 300, 300],
      ["2026-12-05", -100, 200],
      ["2026-12-30", -200, 0],
    ]);
  });
});

describe("the search without internet", () => {
  const search = (text: string, books: Books | null, me = lists.me) =>
    searchBooks(text, { ...lists, me }, "2026-12-30", books).then((all) =>
      all.map((h) => [h.kind, h.title, h.detail]),
    );
  it("finds names, their invoices and pages", async () => {
    expect(await search("kol", shelf())).toEqual([
      ["party", "Kollie", "Customer"],
      ["invoice", "Invoice 7", "Kollie, Late"],
    ]);
    expect(await search("k", shelf())).toEqual([]);
    expect((await search("report", shelf())).map(([kind]) => kind)).toEqual(["page"]);
  });
  it("shows staff only what they may sell, and no page they may not open", async () => {
    const staff = { ...lists.me, roles: ["staff"] };
    expect(await search("kol", null, staff)).toHaveLength(2);
    expect(await search("kol", null, { ...staff, sell: false })).toHaveLength(1);
    expect(await search("report", null, staff)).toEqual([]);
  });
});
