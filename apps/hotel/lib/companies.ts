// Words and small sums of company accounts, the same on every page. The rules are in the
// database (0009_companies.sql).
import { formatMoney, type Currency } from "@corex/core/money";
import { addDays, monthYear, shortDay } from "./days";

export type Invoice = {
  id: string;
  month: string;
  sent_at: string | null;
  due: string | null;
  balance_minor: number;
  open_minor: number;
};

export type InvoiceLook = {
  label: string;
  tone: "neutral" | "warning" | "danger" | "brand" | "info";
};

/** The last day of the month that starts on this day. */
export function monthEnd(month: string): string {
  const next = addDays(month, 32);
  return addDays(`${next.slice(0, 7)}-01`, -1);
}

/** What each invoice waits for. Money that was paid ahead covers the oldest ones first. */
export function invoiceLooks(
  invoices: readonly Invoice[],
  today: string,
): Map<string, InvoiceLook> {
  let ahead = invoices.reduce((t, i) => t + Math.max(0, -i.balance_minor), 0);
  return new Map(
    [...invoices]
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((i): [string, InvoiceLook] => {
        if (!i.sent_at)
          return [
            i.id,
            monthEnd(i.month) < today
              ? { label: "Ready to send", tone: "warning" }
              : { label: "Still counting", tone: "neutral" },
          ];
        if (i.balance_minor <= 0) return [i.id, { label: "Paid", tone: "brand" }];
        if (i.balance_minor <= ahead) {
          ahead -= i.balance_minor;
          return [i.id, { label: "Paid ahead", tone: "brand" }];
        }
        if (i.open_minor <= 0) return [i.id, { label: "Money to check", tone: "info" }];
        const due = i.due ?? today;
        return [
          i.id,
          due < today
            ? { label: `Late since ${shortDay(due)}`, tone: "danger" }
            : { label: `Due ${shortDay(due)}`, tone: "warning" },
        ];
      }),
  );
}

export type Pays = {
  pays_room: boolean;
  pays_food: boolean;
  food_a_day_minor: number | null;
  pays_extras: string[];
};

/** "the room, meals up to US$20.00 a day and laundry"; empty when the guest pays everything. */
export function paysWords(
  pays: Pays,
  extras: readonly { id: string; name: string }[],
  currency: Currency,
): string {
  const parts = [
    pays.pays_room ? "the room" : "",
    pays.pays_food
      ? pays.food_a_day_minor
        ? `meals up to ${formatMoney({ amountMinor: BigInt(pays.food_a_day_minor), currency })} a day`
        : "meals"
      : "",
    ...extras.filter((x) => pays.pays_extras.includes(x.id)).map((x) => x.name.toLowerCase()),
  ].filter(Boolean);
  const last = parts.pop();
  return last === undefined ? "" : parts.length === 0 ? last : `${parts.join(", ")} and ${last}`;
}

export type StatementRow = {
  day: string;
  what: string;
  charged: number;
  paid: number;
  balance: number;
};

/**
 * What the account says for a year: the balance it started with, every invoice that was sent
 * and every payment that counts, with the balance after each.
 */
export function statement(
  invoices: readonly { number: string; month: string; sent: string | null; total: number }[],
  payments: readonly { day: string; what: string; counts: number }[],
  year: number,
): { before: number; rows: StatementRow[]; charged: number; paid: number; balance: number } {
  const all = [
    ...invoices.flatMap((i) =>
      i.sent
        ? [
            {
              day: i.sent,
              what: `Invoice ${i.number}, ${monthYear(i.month)}`,
              charged: i.total,
              paid: 0,
            },
          ]
        : [],
    ),
    ...payments.map((p) => ({ day: p.day, what: p.what, charged: 0, paid: p.counts })),
  ].sort((a, b) => a.day.localeCompare(b.day) || b.charged - a.charged);
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const sum = (list: typeof all, key: "charged" | "paid") => list.reduce((t, r) => t + r[key], 0);
  const old = all.filter((r) => r.day < first);
  const before = sum(old, "charged") - sum(old, "paid");
  let balance = before;
  const rows = all
    .filter((r) => r.day >= first && r.day <= last)
    .map((r) => {
      balance += r.charged - r.paid;
      return { ...r, balance };
    });
  return {
    before,
    rows,
    charged: rows.reduce((t, r) => t + r.charged, 0),
    paid: rows.reduce((t, r) => t + r.paid, 0),
    balance,
  };
}
