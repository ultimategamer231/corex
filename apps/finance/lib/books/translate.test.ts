import { describe, expect, it } from "vitest";
import { withWaiting } from "@/components/books/desk";
import type { Account } from "./copy";
import type { Waiting } from "./device";
import type { Lists } from "./lists";
import { pdfOf } from "./paper-pdf";
import { type Written, writtenIn } from "./translate";
import { waitingWork } from "./waiting";
import type { WorkKind } from "./work";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [CASH, LRD, FUEL, SALES, VAT, KOLLIE] = [1, 2, 3, 4, 5, 6].map(id) as [
  string,
  string,
  string,
  string,
  string,
  string,
];
const TODAY = "2026-12-30";
const place = { type: "cash", staff: false };
const lists: Lists = {
  me: { id: id(9), name: "Fatu", roles: ["staff"], sell: true, buy: true },
  org: { name: "Shop", place: null },
  country: "LR",
  timezone: "Africa/Monrovia",
  main: "USD",
  maxMb: 1,
  currencies: ["USD", "LRD"],
  rates: [{ currency: "LRD", rate: 200, divides: true } as Lists["rates"][number]],
  places: [
    { id: CASH, name: "Cash box", currency: "USD", ...place },
    { id: LRD, name: "Cash box LRD", currency: "LRD", ...place },
  ],
  usual: CASH,
  earned: [{ id: SALES, name: "Sales" }],
  spent: [{ id: FUEL, name: "Fuel" }],
  taxes: [
    {
      id: VAT,
      name: "VAT",
      active: true,
      claim: "50",
      rates: [
        { percent: "16", from: "2027-01-01" },
        { percent: "10", from: "2020-01-01" },
      ],
    },
  ],
  contacts: [
    {
      id: KOLLIE,
      name: "Kollie",
      type: "customer",
      phone: null,
      email: null,
      address: null,
      tax_number: null,
    },
  ],
  items: [],
  selling: {
    settings: { tax_rounding: "line", prices_with_tax: false, pay_days: 30 },
    categories: [{ id: SALES, name: "Sales" }],
    open: [],
    paper: {
      look: { invoice_prefix: "INV-" },
    } as unknown as NonNullable<Lists["selling"]>["paper"],
    logo: null,
  },
  buying: { rounding: "line", categories: [{ id: FUEL, name: "Fuel" }], goods: [] },
  boxes: [{ id: CASH, name: "Cash box", currency: "USD", books: 10_000 }],
  others: null,
};
function write(kind: WorkKind, fields: Record<string, string | File>): Written {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  const written = writtenIn(kind, form, lists, TODAY);
  if ("status" in written) throw new Error(JSON.stringify(written));
  return written;
}
const wrong = (kind: WorkKind, fields: Record<string, string | File>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  const written = writtenIn(kind, form, lists, TODAY);
  return "status" in written ? written.fieldErrors : null;
};
const waits = ({ work }: Written): Waiting[] =>
  work.map((w, i) => ({
    ...w,
    user: id(9),
    seq: i + 1,
    madeAt: `${TODAY}T10:00:00.000Z`,
    clockOff: 0,
    photos: 0,
    happened: 0,
  }));

const spent = {
  id: id(20),
  type: "expense",
  date: TODAY,
  account_id: CASH,
  amount: "110.00",
  category_id: FUEL,
  tax: VAT,
};
const line = {
  item: null,
  description: "Rice",
  quantity: "3",
  price: "10.05",
  discount: "",
  tax: VAT,
  account: null,
  note: "",
};
const invoice = {
  id: id(21),
  party_id: KOLLIE,
  currency: "USD",
  date: TODAY,
  until: "2027-01-29",
  lines: JSON.stringify([line]),
  then: "finish",
};

describe("what was typed without internet, as the server gets it (FIN-38)", () => {
  it("works out money out with its tax and the part that is claimed back", () => {
    const { work } = write("money", spent);
    expect(work[0]?.data).toMatchObject({
      kind: "out",
      amount: 11_000,
      parts: [{ account: FUEL, amount: 11_000, tax: VAT }],
    });
    // 10.00 tax is inside, and half of it comes back: 105.00 is the cost.
    expect(work[0]?.about).toMatchObject({ profit: [[FUEL, 10_500]], moves: -11_000 });
  });
  it("uses the tax of the day, and prices with the rounding of the business", () => {
    const { work } = write("invoice", invoice);
    // 30.15 and 10% of it, 3.015, rounded to 3.02.
    expect(work[0]?.data).toMatchObject({ total: 3_317, finish: true });
    expect(work[0]?.about.profit).toEqual([[SALES, -3_015]]);
  });
  it("puts somebody new on the list first, and only once", () => {
    const { work } = write("money", {
      ...spent,
      counterparty_id: "new",
      contact_name: "Diesel shop",
    });
    expect(work.map((w) => w.kind)).toEqual(["contact", "money"]);
    expect(work[1]?.data.contact).toBe(work[0]?.id);
    const again = write("money", { ...spent, counterparty_id: "new", contact_name: "KOLLIE" });
    expect(again.work.map((w) => w.kind)).toEqual(["money"]);
    expect(again.work[0]?.data.contact).toBe(KOLLIE);
  });
  it("refuses what the server would refuse", () => {
    expect(wrong("money", { ...spent, date: "2026-12-31" })).toHaveProperty("date");
    expect(wrong("money", { ...spent, amount: "0" })).toHaveProperty("amount");
    expect(wrong("invoice", { ...invoice, lines: "[]" })).toHaveProperty("lines");
    const photo = (type: string, size = 10) => new File([new Uint8Array(size)], "a", { type });
    expect(wrong("money", { ...spent, receipt: photo("text/html") })).toHaveProperty("receipt");
    expect(wrong("money", { ...spent, receipt: photo("image/png", 1_000_001) })).toHaveProperty(
      "receipt",
    );
    const count = { id: id(22), account: CASH, day: TODAY, counted: "90", seen: "10000" };
    expect(wrong("count", count)).toHaveProperty("reason");
  });
});

const own = (key: string | null, id: string, currency: string | null = null): Account => ({
  id,
  code: "",
  name: "",
  type: "asset",
  section: "",
  key,
  currency,
});
const book = {
  accounts: [
    own(null, CASH, "USD"),
    own(null, LRD, "LRD"),
    own("customers", "owed"),
    own("tax_collected", "tax"),
    own(null, FUEL),
    own("sales", SALES),
  ],
};

describe("the lists while work waits", () => {
  it("shows the new customer, the open invoice and what is left of it", () => {
    const made = waits(write("invoice", invoice)).map((w) => ({
      ...w,
      doc: w.doc && { ...w.doc, number: "INV-B-000001" },
    })) as Waiting[];
    const paid = waits(
      write("payment", {
        id: id(23),
        customer: KOLLIE,
        amount: "20",
        method: "cash",
        account_id: CASH,
        date: TODAY,
        uses: JSON.stringify([{ invoice: invoice.id, amount: "20" }]),
      }),
    );
    const now = withWaiting(lists, [...made, ...paid]);
    expect(now.selling?.open).toMatchObject([{ name: "INV-B-000001", open: 1_317 }]);
    expect(now.boxes[0]?.books).toBe(12_000);
    // Twice in the list would be twice the money.
    const arrived = { ...lists, selling: now.selling };
    expect(withWaiting(arrived, made).selling?.open).toHaveLength(1);
  });
  it("counts money in another currency with the latest rate", () => {
    const lrd = waits(write("money", { ...spent, account_id: LRD, tax: "", amount: "4000" }));
    const entry = (waiting: Waiting[], from = lists) =>
      waitingWork(waiting, from, book).entries.map((e) =>
        e.lines.map((l) => [l.account, l.base, l.onlyBilled, l.minor]),
      );
    expect(entry(lrd)).toEqual([
      [
        [LRD, -2_000, false, -400_000],
        [FUEL, 2_000, false, undefined],
      ],
    ]);
    // An invoice counts on paid basis only when somebody pays it, and its tax is nobody's income.
    expect(entry(waits(write("invoice", invoice)))).toEqual([
      [
        ["owed", 3_317, false, undefined],
        [SALES, -3_015, true, undefined],
        ["tax", -302, false, undefined],
      ],
    ]);
    expect(entry(lrd, { ...lists, rates: [] })).toEqual([]);
  });
});

it("makes a PDF whose table says where every part begins", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
  const pdf = Buffer.from(
    pdfOf(
      [
        { width: 1, height: 1, jpeg },
        { width: 1, height: 1, jpeg },
      ],
      595,
      842,
    ),
  ).toString("latin1");
  expect(pdf).toContain("/Count 2 /Kids [3 0 R 6 0 R]");
  const table = pdf.slice(Number(/startxref\n(\d+)/.exec(pdf)?.[1]));
  const starts = [...table.matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
  expect(starts).toHaveLength(8);
  starts.forEach((start, i) => {
    expect(pdf.slice(start).startsWith(`${i + 1} 0 obj`)).toBe(true);
  });
});

describe("hours written down without internet (FIN-57, FIN-104)", () => {
  const PROJECT = id(30);
  const hours = { id: id(31), date: TODAY, time: "7:30", project: PROJECT, note: "Roof" };
  const own = { ...lists, hours: { people: null } };
  const read = (fields: Record<string, string>, from: Lists) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    return writtenIn("hours", form, from, TODAY);
  };

  it("are the minutes of one day, for the person who signs in", () => {
    expect(read(hours, own)).toMatchObject({
      work: [
        {
          kind: "hours",
          data: { date: TODAY, minutes: 450, project: PROJECT, billable: false, note: "Roof" },
          about: { time: "7 h 30 min" },
        },
      ],
      photos: [],
    });
  });

  it("are refused when they are no time, longer than a day, or for no employee", () => {
    for (const time of ["", "abc", "25", "-1"])
      expect(read({ ...hours, time }, own)).toMatchObject({ status: "error" });
    // Somebody whose sign-in belongs to no employee has no hours of their own.
    expect(read(hours, lists)).toMatchObject({ status: "error" });
  });
});
