// The part of the Finance demo about the bank: two finished months, and the statement of the last month
// ready to match. The bank has a charge the books do not have, one payment was written down twice, one with
// a wrong amount, and a transfer of the last day is still on its way.
import { randomUUID } from "node:crypto";
import { addDays, asUser, type SeedContext } from "./seed.ts";

type Booked = {
  entry_id: string;
  line_no: number;
  day: string;
  amount: string;
  memo: string;
  contact: string | null;
};
export type Month = { from: string; to: string };

const TWICE = "Truck hire to Ganta";
const WRONG = "Delivery for Paynesville school";

/** The way banks write: capitals, short, with a number. */
function bankText(e: Booked, number: number): string {
  const who = (e.contact ?? "").toUpperCase().slice(0, 28);
  if (/deposited/i.test(e.memo)) return `CASH DEP RANDALL ST ${number}`;
  if (/charges/i.test(e.memo)) return "LEDGER FEE AND CHARGES";
  if (Number(e.amount) > 0) return `TRF FROM ${who || "CUSTOMER"} REF ${number}`;
  if (/rent/i.test(e.memo) && !who) return `STANDING ORDER ${number} RENT`;
  return `CHQ ${number} ${who || e.memo.toUpperCase().slice(0, 28)}`;
}

/** `months`: the last three full ones, the oldest first. */
export async function seedBank(
  ctx: SeedContext,
  use: {
    accountant: string;
    bank: string;
    mobile: string;
    cash: string;
    cat: (name: string) => string;
    months: [Month, Month, Month];
  },
): Promise<void> {
  const { tx, schema: s, random } = ctx;
  const { months, bank, mobile, cash, cat } = use;
  const [oldest, middle, last] = months;
  const isJson = (a: unknown) => typeof a === "object" && a !== null;
  const call = async <T>(fn: string, args: unknown[]) => {
    const places = args.map((a, i) => `$${i + 1}${isJson(a) ? "::text::jsonb" : ""}`);
    const [row] = await tx.unsafe<{ v: T }[]>(
      `select ${s}.${fn}(${places.join(", ")}) as v`,
      args.map((a) => (isJson(a) ? JSON.stringify(a) : a)) as never[],
    );
    return row?.v as T;
  };
  const money = (day: string, amount: number, category: string, memo: string) =>
    call("record_money", [
      randomUUID(),
      amount > 0 ? "in" : "out",
      day,
      bank,
      Math.abs(amount),
      [{ account: cat(category), amount: Math.abs(amount) }],
      null,
      memo,
    ]);

  const bookedOn = (account: string, to: string) =>
    tx.unsafe<Booked[]>(
      `select l.entry_id, l.line_no, l.entry_date::text as day,
        (l.debit_minor - l.credit_minor)::text as amount, coalesce(e.memo, '') as memo,
        (select min(c.name) from ${s}.journal_lines z
          join ${s}.counterparties c on c.id = z.contact_id where z.entry_id = l.entry_id) as contact
       from ${s}.journal_lines l join ${s}.journal_entries e on e.id = l.entry_id
       where l.account_id = $1 and l.entry_date between $2 and $3
         and l.debit_minor + l.credit_minor > 0
       order by l.entry_date, e.entry_no, l.line_no`,
      [account, oldest.from, to],
    );
  /** One statement for each month; all but the last month are matched and finished. */
  const bringIn = async (
    account: string,
    which: Month[],
    lines: { day: string; amount: number; text: string; ref: string }[],
  ) => {
    let balance = Number(await call<string>("balance_of", [account, addDays(oldest.from, -1)]));
    for (const month of which) {
      const { from, to } = month;
      const own = lines.filter((l) => l.day >= from && l.day <= to);
      if (own.length === 0) continue;
      const opening = balance;
      balance += own.reduce((sum, l) => sum + l.amount, 0);
      const statement = {
        source: "file:list:demo",
        file_name: `statement-${from.slice(0, 7)}.csv`,
        from,
        to,
        opening,
        closing: balance,
        lines: own,
      };
      await call("take_statement", [randomUUID(), account, statement]);
      if (month === last) continue;
      const known = await tx.unsafe<{ id: string; ref: string }[]>(
        `select l.id, a.bank_ref as ref from ${s}.statement_lines l
         join ${s}.statement_seen a on a.line_id = l.id
         where l.account_id = $1 and l.day between $2 and $3 order by l.n`,
        [account, from, to],
      );
      for (const { id, ref } of known) {
        const [entry, line] = ref.split(" ");
        await tx.unsafe(
          `select ${s}.match_lines($1, $2, array[$3::uuid], $4::text::jsonb, 'suggested')`,
          [randomUUID(), account, id, JSON.stringify([{ entry, line: Number(line) }])],
        );
      }
      await call("finish_matching", [randomUUID(), account, to, balance]);
    }
  };

  await asUser(ctx, use.accountant, async () => {
    // The mistakes of the last month.
    const market = addDays(last.from, 13);
    await money(market, -18_500, "Transport and travel", TWICE);
    await money(addDays(market, 1), -18_500, "Transport and travel", TWICE);
    await money(addDays(market, 3), 54_000, "Delivery fees", WRONG);

    const booked = await bookedOn(bank, last.to);
    let paid = false;
    const lines = booked.flatMap((e, i) => {
      const line = {
        day: e.day,
        amount: Number(e.amount),
        text: bankText(e, 40_100 + i),
        ref: `${e.entry_id} ${e.line_no}`,
      };
      if (e.memo === TWICE) {
        // The bank paid it once.
        if (paid) return [];
        paid = true;
      }
      // Somebody typed 540.00, and 504.00 came.
      if (e.memo === WRONG)
        return [{ ...line, amount: 50_400, text: "TRF FROM PAYNESVILLE SCHOOL DELIVERY" }];
      // A cheque takes some days; the ones of the last day are still on their way.
      if (line.amount > 0) return [line];
      const later = addDays(e.day, random.int(0, 3));
      return later > last.to || e.day === last.to ? [] : [{ ...line, day: later }];
    });
    lines.push({
      day: addDays(last.to, -1),
      amount: -1_250,
      text: "MONTHLY MAINT FEE",
      ref: "FEE",
    });
    lines.sort((a, b) => a.day.localeCompare(b.day));

    await bringIn(bank, months, lines);
    // Mobile money agrees to the cent. Its last statement was not brought in yet.
    await bringIn(
      mobile,
      [oldest, middle],
      (await bookedOn(mobile, middle.to)).map((e, i) => ({
        day: e.day,
        amount: Number(e.amount),
        text: `MOMO ${730_200 + i} ${(e.contact ?? "WALLET").toUpperCase().slice(0, 28)}`,
        ref: `${e.entry_id} ${e.line_no}`,
      })),
    );
    await call("save_bank_rule", [
      randomUUID(),
      {
        contains: "MAINT FEE",
        direction: "out",
        category: cat("Bank and mobile money fees"),
        memo: "Account maintenance",
      },
    ]);

    // The cash box, counted at the end of the last two months.
    const counts: [day: string, off: number, reason: string | null][] = [
      [addDays(last.from, -1), 0, null],
      [last.to, -500, "Change given wrong on the market day"],
    ];
    for (const [day, off, reason] of counts) {
      const books = Number(await call<string>("balance_of", [cash, day]));
      if (books + off >= 0)
        await call("count_cash", [randomUUID(), cash, day, books + off, books, reason]);
    }
  });
}
