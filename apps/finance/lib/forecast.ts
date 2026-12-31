// The money of the next weeks (FIN-58): the database works it out, this puts it into words.
import { words } from "@/words";
import type { Show } from "./show";

const W = words.forecast;
export type ForecastKind = keyof typeof W.kinds;
export const RANGES = [30, 60, 90] as const;

export type Forecast = {
  today: string;
  to: string;
  start: number;
  limit: number;
  end: number;
  days: { day: string; in: number; out: number; after: number }[];
  low: { day: string; after: number } | null;
  lowest: { day: string; after: number };
  kinds: { kind: ForecastKind; count: number; amount: number }[];
  late: { count: number; amount: number };
};

/** Every day of the time, also those on which nothing moves. */
export function everyDay(f: Pick<Forecast, "today" | "to" | "start" | "days">): Forecast["days"] {
  const moves = new Map(f.days.map((d) => [d.day, d]));
  const all: Forecast["days"] = [];
  let after = f.start;
  for (let at = Date.parse(f.today); at <= Date.parse(f.to); at += 86_400_000) {
    const day = new Date(at).toISOString().slice(0, 10);
    const move = moves.get(day);
    after = move?.after ?? after;
    all.push({ day, in: move?.in ?? 0, out: move?.out ?? 0, after });
  }
  return all;
}

type Item = { kind: string; name: string | null; due: string };
/** "Salaries of January 2027", or the invoice and its customer. */
export function itemName({ kind, name, due }: Item, show: Show): string {
  const next = kind.endsWith("_next");
  const plain = (() => {
    if (kind.startsWith("salaries")) return W.names.salaries(show.month(due));
    const tax = /^(\d{4}-\d{2}) - (\d{4}-\d{2})$/.exec(name ?? "");
    if (tax) {
      const [from, to] = [`${tax[1] ?? ""}-01`, `${tax[2] ?? ""}-01`].map(show.month);
      return from === to ? W.names.taxOne(from ?? "") : W.names.tax(from ?? "", to ?? "");
    }
    const month = /^(.*), (\d{4}-\d{2})$/.exec(name ?? "");
    if (month && !kind.includes("invoice") && !kind.includes("bill"))
      return W.names.due(month[1] ?? "", show.month(`${month[2] ?? ""}-01`));
    return name ?? "";
  })();
  return next ? W.names.next(plain) : plain;
}

/** The page behind it. */
export function itemHref({ kind, source_id: id }: { kind: string; source_id: string | null }) {
  const pages: Partial<Record<ForecastKind, string>> = {
    invoice: `/invoices/${id}`,
    bill: `/bills/${id}`,
    repeating_invoice: `/invoices/repeating/${id}`,
    repeating_bill: `/bills/repeating/${id}`,
    salaries: `/payroll/runs/${id}`,
    payroll_due: `/payroll/runs/${id}`,
    tax: `/taxes/${id}`,
    loan: `/loans/${id}`,
  };
  if (kind === "kept_tax") return "/taxes/kept";
  if (kind === "tax_next") return "/taxes";
  return id ? (pages[kind as ForecastKind] ?? null) : null;
}
