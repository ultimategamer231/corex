// The part of the Finance demo about what the business owns and what it borrowed: a pickup and a laptop that
// lose value each month, a motorbike that was sold, a freezer nobody put on the list yet, a bank loan whose next
// payment is due this week, and money of a savings group in Liberian dollars.
import { randomUUID } from "node:crypto";
import { caller } from "./finance-projects.ts";
import { addDays, asUser, day, type SeedContext } from "./seed.ts";

type Bought = {
  name: string;
  memo: string;
  account: "vehicles" | "equipment";
  /** How many days ago, the price in cents, and what it is worth after so many months. */
  back: number;
  price: number;
  end: number;
  months: number;
  code: string;
  place: string;
};

/** Before any month is closed, so every month has its part on its own last day. */
export async function seedThings(
  ctx: SeedContext,
  use: { accountant: string; bank: string; cash: string; mobile: string },
): Promise<void> {
  const { tx, schema: s } = ctx;
  const call = caller(ctx);
  const today = day();
  const ago = (days: number) => addDays(today, -days);
  const value = async (query: string, params: unknown[]) => {
    const [row] = await tx.unsafe<{ v: string }[]>(query, params as never[]);
    if (!row) throw new Error("The demo needs an answer here.");
    return row.v;
  };
  const accountOf = (key: string) =>
    value(`select id as v from ${s}.chart_accounts where key = $1`, [key]);
  const party = async (name: string) => {
    const id = randomUUID();
    await tx.unsafe(`insert into ${s}.counterparties (id, name, type) values ($1, $2, 'both')`, [
      id,
      name,
    ]);
    return id;
  };
  const pay = async (b: Pick<Bought, "memo" | "account" | "back" | "price">) => {
    const id = randomUUID();
    const account = await accountOf(b.account);
    await tx.unsafe(
      `select ${s}.record_money($1, 'out', $2, $3, $4, $5::text::jsonb, null, $6, null)`,
      [id, ago(b.back), use.bank, b.price, JSON.stringify([{ account, amount: b.price }]), b.memo],
    );
    return { source_kind: "money", source_id: id, account };
  };
  const own = async (b: Bought) => {
    const id = randomUUID();
    await call("list_thing", [
      id,
      {
        ...(await pay(b)),
        name: b.name,
        code: b.code,
        place: b.place,
        bought_on: ago(b.back),
        cost: b.price,
        end: b.end,
        months: b.months,
        first_month: `${ago(b.back).slice(0, 7)}-01`,
      },
    ]);
    return id;
  };

  await asUser(ctx, use.accountant, async () => {
    await own({
      name: "White delivery pickup",
      memo: "Pickup for deliveries, used",
      account: "vehicles",
      back: 420,
      price: 1_250_000,
      end: 250_000,
      months: 60,
      code: "Plate 48-210",
      place: "Main shop",
    });
    const motorbike = await own({
      name: "Delivery motorbike",
      memo: "Motorbike for small deliveries",
      account: "vehicles",
      back: 390,
      price: 145_000,
      end: 25_000,
      months: 36,
      code: "Plate 7-733",
      place: "Duala branch",
    });
    await own({
      name: "Office laptop",
      memo: "Laptop for the office",
      account: "equipment",
      back: 210,
      price: 86_000,
      end: 0,
      months: 36,
      code: "LT-01",
      place: "Office",
    });
    // Nobody said yet what it is, so it waits at the top of the page.
    await pay({
      memo: "Chest freezer for cold drinks",
      account: "equipment",
      back: 18,
      price: 64_000,
    });
    await call("end_thing", [
      motorbike,
      {
        what: "sold",
        day: ago(12),
        reason: "The pickup does its work now",
        money: { id: randomUUID(), account: use.cash, amount: 90_000 },
      },
    ]);

    const borrow = async (
      loan: Record<string, unknown> & { account: string; first_on: string },
      paid: number,
    ) => {
      const id = randomUUID();
      await call("add_loan", [id, { got: "money", every: "month", ...loan }]);
      for (let n = 0; n < paid; n++) {
        const step = await value(
          `select json_build_object('date', due_on, 'amount', part_minor + interest_minor)::text as v
           from ${s}.loan_steps where loan_id = $1 and state = 'waiting' order by n limit 1`,
          [id],
        );
        const due = JSON.parse(step) as { date: string; amount: number };
        const p = { what: "loan_payment", loan: id, account: loan.account, ...due };
        await call("spend", [randomUUID(), p]);
      }
    };
    // The first day is counted back from the next payment, so one is always due this week.
    const months = (from: string, n: number) =>
      value(`select ($1::date - make_interval(months => $2::int))::date::text as v`, [from, n]);
    const first = await months(addDays(today, 4), 9);
    await borrow(
      {
        name: "Loan for the pickup",
        contact: await party("Bright Coast Savings and Loan"),
        currency: "USD",
        amount: 1_000_000,
        account: use.bank,
        day: await months(first, 1),
        percent: 14,
        way: "equal",
        payments: 24,
        first_on: first,
        note: "The pickup is the security.",
      },
      9,
    );
    const second = await months(addDays(today, 16), 3);
    await borrow(
      {
        name: "Market women savings group",
        contact: await party("Duala Savings Group"),
        currency: "LRD",
        amount: 60_000_000,
        account: use.mobile,
        day: await months(second, 1),
        percent: 0,
        way: "parts",
        payments: 10,
        first_on: second,
      },
      3,
    );
  });
}
