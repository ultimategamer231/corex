// The form shows a total while somebody types (packages/core/src/pricing.ts), and the database
// works it out again when it saves. Both must always say the same, to the cent (FIN-16, FIN-18).
import {
  creditPart,
  lineAmount,
  priceLines,
  type PriceLine,
  type TaxRate,
} from "@corex/core/pricing";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seededRandom } from "../src/demo/random.ts";
import { type Business, openBusiness } from "./finance-helpers.ts";

let b: Business;
let customer: string;
let sales: string;
let cost: string;
const taxes: TaxRate[] = [];
const random = seededRandom(20_270_115);

beforeAll(async () => {
  b = await openBusiness("t_fin_price");
  customer = await b.value(
    `insert into {s}.counterparties (name, type) values ('Price Tester', 'customer') returning id`,
  );
  sales = await b.account("sales");
  cost = await b.value(`select id from {s}.chart_accounts where name = 'Rent'`);
  for (const [name, percent] of [
    ["VAT", "16"],
    ["GST", "7.5"],
    ["Levy", "2.125"],
  ] as const) {
    const id = randomUUID();
    await b.call("owner", "save_tax", [id, name, percent, null]);
    taxes.push({ id, name, percent });
  }
}, 60_000);
afterAll(() => b.close());

function lines(): PriceLine[] {
  return Array.from({ length: random.int(1, 7) }, () => ({
    quantity: random.pick(["1", "3", "0.3333", "2.5", "12", "0.0001", String(random.int(1, 400))]),
    price: random.pick([0, 1, 99, random.int(1, 5_000), random.int(1, 90_000_000)]),
    discount: random.pick(["0", "0", "10", "33.33", "99.99", "100"]),
    tax: random.pick([null, ...taxes]),
  }));
}
const forDatabase = (list: PriceLine[], account = sales) =>
  JSON.stringify(
    list.map((l) => ({
      description: "Something",
      quantity: l.quantity,
      price: l.price,
      discount: l.discount,
      tax: l.tax?.id ?? null,
      ...(l.tax && l.taxGiven !== undefined ? { tax_amount: l.taxGiven } : {}),
      account,
    })),
  );

describe("a total in the form", () => {
  it.each(["invoice", "line"] as const)(
    "is the one the database saves, rounded once for each %s",
    async (rounding) => {
      await b.call("owner", "save_selling_settings", [rounding, false, 30, 90]);
      for (let i = 0; i < 150; i++) {
        const included = random.chance(0.5);
        // Every second one is a bill: some of its taxes are typed the way the supplier wrote them.
        const bill = i % 2 === 1;
        const list = lines().map((l) =>
          bill && l.tax && random.chance(0.4)
            ? { ...l, taxGiven: random.int(0, included ? Number(lineAmount(l)) : 5_000) }
            : l,
        );
        const mine = priceLines(list, included, rounding);
        const theirs = await b.rows<{ amount: string; tax: string }>(
          `select amount_minor::text as amount, tax_minor::text as tax
           from {s}.price_lines($1::text::jsonb, '2027-01-15', $2, $3) order by line_no`,
          [forDatabase(list, bill ? cost : sales), included, bill],
        );
        expect(
          mine.lines.map((l) => [l.shown - (included ? l.tax : 0), l.tax]),
          JSON.stringify({ list, included }),
        ).toEqual(theirs.map((t) => [Number(t.amount), Number(t.tax)]));
        const sum = theirs.reduce((all, t) => all + Number(t.amount) + Number(t.tax), 0);
        expect(mine.total).toBe(sum);
      }
    },
    60_000,
  );
});

describe("a credit note in the form", () => {
  it("is the one the database makes, part after part until nothing is left", async () => {
    await b.call("owner", "save_selling_settings", ["invoice", false, 30, 90]);
    for (let i = 0; i < 12; i++) {
      const included = i % 2 === 0;
      const tax = random.pick(taxes);
      const quantity = random.int(3, 9);
      const list = [
        { quantity: String(quantity), price: random.int(100, 9_999), discount: "3", tax },
      ];
      const id = randomUUID();
      await b.call("accountant", "save_sales_invoice", [
        id,
        customer,
        "USD",
        null,
        null,
        JSON.parse(forDatabase(list)),
        { tax_included: included },
      ]);
      await b.call("accountant", "issue_sales_invoice", [id, "2027-01-10"]);
      const [sold] = priceLines(list, included, "invoice").lines;
      if (!sold) throw new Error("no line");
      const line = await b.value(`select id from {s}.sales_lines where invoice_id = $1`, [id]);
      const now = {
        quantity: String(quantity),
        shown: sold.shown,
        left: sold.shown,
        tax: sold.tax,
        taxLeft: sold.tax,
        back: "0" as string | null,
      };
      // Twice a number of them, once an amount, then everything that is left.
      const asks = [
        { quantity: "1" },
        { quantity: "0.5" },
        { amount: Math.max(1, Math.floor(sold.shown / 10)) },
        null,
      ];
      for (const ask of asks) {
        const part = ask ?? { amount: now.left };
        const mine = creditPart(now, part, included);
        const note = randomUUID();
        await b.call("accountant", "credit_invoice", [
          note,
          id,
          "2027-01-12",
          "Came back",
          [{ line, ...part }],
        ]);
        const [theirs] = await b.rows<{ total: string; tax: string }>(
          `select total_minor::text as total, tax_minor::text as tax from {s}.credit_notes where id = $1`,
          [note],
        );
        expect([mine?.total, mine?.tax]).toEqual([Number(theirs?.total), Number(theirs?.tax)]);
        now.left -= mine?.shown ?? 0;
        now.taxLeft -= mine?.tax ?? 0;
        now.back =
          "quantity" in part && now.back !== null
            ? String(Number(now.back) + Number(part.quantity))
            : null;
      }
      expect([now.left, now.taxLeft]).toEqual([0, 0]);
      expect(
        await b.value(`select credited_minor = total_minor from {s}.sales_invoices where id = $1`, [
          id,
        ]),
      ).toBe(true);
    }
  }, 60_000);
});
