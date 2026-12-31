// The part of the Finance demo about keeping control: tax that is kept back from a supplier, a large expense
// that waits for the Owner, a budget, a cost over a year, and what the forecast needs to know.
import { randomUUID } from "node:crypto";
import type { Month } from "./finance-bank.ts";
import { addDays, asUser, day, type SeedContext } from "./seed.ts";

/** Runs before the months are matched with the bank and closed. */
export async function seedKeptTax(
  ctx: SeedContext,
  use: {
    accountant: string;
    vendors: { id: string; name: string }[];
    bank: string;
    cat: (name: string) => string;
    /** The first month of the insurance. */
    insured: Month;
  },
): Promise<void> {
  const { tx, schema: s } = ctx;
  const today = day();
  const ago = (days: number) => addDays(today, -days);
  const call = caller(ctx);
  const supplier = use.vendors.find((v) => v.name === "Bomi Transport Union");
  if (!supplier) throw new Error("The demo needs its transport company.");
  // It stands on the list for the tax office.
  await tx.unsafe(`update ${s}.counterparties set tax_number = '500 118 204' where id = $1`, [
    supplier.id,
  ]);
  const services = randomUUID();
  await asUser(ctx, use.accountant, async () => {
    // As in apps/finance/content/countries.ts; the day it is due is an example.
    const authority = "Liberia Revenue Authority";
    const source = "PwC Worldwide Tax Summaries, Liberia";
    for (const [id, name, percent] of [
      [services, "Services", 10],
      [randomUUID(), "Rent of homes", 10],
      [randomUUID(), "Services from abroad", 20],
    ] as const)
      await call("save_kept_tax", [id, { name, percent, authority, due_day: 15, source }]);
    await call("set_supplier_tax", [supplier.id, services]);

    for (const [i, back] of [97, 66, 35, 2].entries()) {
      const amount = [24_000, 31_000, 26_000, 28_500][i] ?? 0;
      const bill = randomUUID();
      const line = {
        description: "Truck to Buchanan and back",
        quantity: 1,
        price: amount,
        account: use.cat("Transport and travel"),
      };
      await call("save_bill", [
        bill,
        {
          contact: supplier.id,
          currency: "USD",
          number: `BT-${90 + i * 9}`,
          date: ago(back + 7),
          due: addDays(today, 14 - back),
          lines: [line],
          files: [],
        },
      ]);
      await call("book_bill", [bill, true]);
      await call("spend", [
        randomUUID(),
        {
          what: "supplier",
          contact: supplier.id,
          amount: amount - amount / 10,
          method: "bank",
          account: use.bank,
          date: ago(back),
          uses: [{ bill, amount }],
          tax: services,
          reference: `BT-76${10 + i}`,
        },
      ]);
    }
    // Every list whose day has come was handed over in time.
    const lists = await tx.unsafe<{ ids: string[]; due: string }[]>(
      `select array_agg(id::text order by id) as ids, due_on::text as due from ${s}.supplier_taxes
       where due_on <= $1 group by due_on order by due_on`,
      [today],
    );
    for (const { ids, due } of lists)
      await tx.unsafe(`select ${s}.pay_kept_tax($1, $2::uuid[], $3, null, $4, $5)`, [
        randomUUID(),
        ids,
        use.bank,
        addDays(due, -4),
        `LRA-${due.slice(0, 7)}`,
      ]);

    // The insurance of a year, paid at once: each month counts a twelfth.
    const insurance = randomUUID();
    const account = use.cat("Insurance");
    const name = "Insurance of the shop for a year";
    await call("spend", [
      insurance,
      {
        what: "money",
        kind: "out",
        date: addDays(use.insured.from, 2),
        account: use.bank,
        amount: 144_000,
        parts: [{ account, amount: 144_000 }],
        memo: name,
      },
    ]);
    await call("spread_cost", [
      randomUUID(),
      {
        source_kind: "money",
        source_id: insurance,
        account,
        amount: 144_000,
        first_month: use.insured.from,
        months: 12,
        name,
      },
    ]);
  });
}

/** Runs last: a budget from what really happened, the limit, and one expense above it. */
export async function seedPlans(
  ctx: SeedContext,
  use: {
    owner: string;
    accountant: string;
    bank: string;
    cat: (name: string) => string;
    /** The last twelve months that are over. */
    year: Month;
  },
): Promise<void> {
  const { tx, schema: s } = ctx;
  const today = day();
  const call = caller(ctx);
  await asUser(ctx, use.owner, () => call("set_expense_limit", [300_000]));
  await asUser(ctx, use.accountant, async () => {
    // What a month usually was, a little more or less, in steps of ten dollars.
    const usual = await tx.unsafe<{ id: string; month: number }[]>(
      `select account_id as id, (amount / 12)::float8 as month
       from ${s}.profit_and_loss($1, $2, 'billed') where amount >= 12000 order by account_id`,
      [use.year.from, use.year.to],
    );
    const factor = [1.05, 0.9, 1.1, 1, 0.95];
    const lines = usual.flatMap((u, i) => {
      const plan = u.month * (factor[i % factor.length] ?? 1);
      return Array.from({ length: 12 }, (_m, n) => ({
        account: u.id,
        month: `${today.slice(0, 4)}-${String(n + 1).padStart(2, "0")}-01`,
        amount: Math.max(1, Math.round(plan / 1000)) * 1000,
      }));
    });
    await call("save_budget", [lines]);
    await call("save_forecast_settings", [1_000_000, 14]);
    for (const [name, kind, days, amount] of [
      ["New delivery truck, first payment", "out", 38, 850_000],
      ["Refund of import duty", "in", 19, 90_000],
    ] as const)
      await call("save_expected", [
        randomUUID(),
        { name, kind, day: addDays(today, days), amount },
      ]);

    // Above the limit: nothing is booked before the Owner agrees.
    const account = use.cat("Generator and fuel");
    await call("spend", [
      randomUUID(),
      {
        what: "money",
        kind: "out",
        date: today,
        account: use.bank,
        amount: 420_000,
        parts: [{ account, amount: 420_000 }],
        memo: "New generator for the Duala branch",
      },
    ]);
  });
}

/** Calls a function of the books; objects go as JSON. */
function caller({ tx, schema: s }: SeedContext) {
  const isJson = (a: unknown) => typeof a === "object" && a !== null;
  return (fn: string, args: unknown[]) => {
    const places = args.map((a, i) => `$${i + 1}${isJson(a) ? "::text::jsonb" : ""}`).join(", ");
    return tx.unsafe(
      `select ${s}.${fn}(${places})`,
      args.map((a) => (isJson(a) ? JSON.stringify(a) : a)) as never[],
    );
  };
}
