import type { Tables } from "@corex/db/types/finance";
import { rows } from "@corex/product/queries";
import type { Look } from "./selling";
import type { Show } from "./show";
import type { FinanceDb } from "./supabase";
import { words } from "@/words";

const W = words.taxes;

/** One line of a return: a tax with its percentage, what was sold or bought. */
export type Figure = {
  side: string;
  source: string | null;
  name: string | null;
  percent: number | null;
  net: number;
  tax: number;
  /** The part of the tax that cannot be claimed back. */
  cost: number;
};

export type TaxWork = {
  from: string;
  to: string;
  /** Whether the period is over, so it can be handed in. */
  over: boolean;
  due: string | null;
  changes: number;
  unpaid: {
    id: string;
    from: string;
    to: string;
    currency: string;
    open: number;
    due: string | null;
  }[];
};

/** What waits with the tax office; nothing without a tax return. */
export async function loadTaxWork(db: FinanceDb): Promise<TaxWork | null> {
  return rows(await db.rpc("tax_work")) as TaxWork | null;
}

export type TaxSetup = {
  period_months: number;
  first_month: number;
  first_day: string;
  currency: string;
  due_days: number | null;
  left_over: "carry" | "ask_back";
};
export async function loadTaxSetup(db: FinanceDb): Promise<TaxSetup | null> {
  return db
    .from("tax_setup")
    .select("period_months, first_month, first_day, currency, due_days, left_over")
    .maybeSingle()
    .then(rows) as Promise<TaxSetup | null>;
}

/** Everything up to a day that no return has yet, as the next one will count it. */
export async function loadOpenFigures(
  db: FinanceDb,
  to: string,
  from = "1900-01-01",
): Promise<Figure[]> {
  const found = rows(await db.rpc("tax_figures", { p_from: from, p_to: to, p_open: true }));
  return found.map((f) => ({
    side: f.side,
    source: f.source,
    name: f.name,
    percent: f.percent,
    net: Number(f.net_minor),
    tax: Number(f.tax_minor),
    cost: Number(f.cost_tax_minor),
  }));
}

type Kept = Record<"side" | "name" | "source", string | null> &
  Record<"percent" | "net" | "tax" | "cost" | "net_own" | "tax_own" | "cost_own", number>;

/** The figures a return was made with, in its own currency. */
export const keptFigures = (figures: unknown): Figure[] =>
  (figures as Kept[]).map((f) => ({
    side: f.side ?? "",
    source: f.source,
    name: f.name,
    percent: f.percent,
    net: f.net_own,
    tax: f.tax_own,
    cost: f.cost_own,
  }));

export const taxSum = (figures: readonly Figure[], side: "sold" | "bought") =>
  figures.reduce((sum, f) => sum + (f.side === side ? f.tax : 0), 0);

/** "October 2026", or "October 2026 to December 2026". */
export function periodName(from: string, to: string, show: Pick<Show, "month">): string {
  const [first, last] = [show.month(from), show.month(to)];
  return first === last ? first : W.period(first, last);
}

type Return = Pick<
  Tables<"tax_returns">,
  "status" | "due_minor" | "left_minor" | "settled_minor" | "left_over" | "used_in"
>;
export function returnState(r: Return): { look: Look; label: string } {
  const S = W.states;
  if (r.status === "void") return { look: "quiet", label: S.void };
  const open = r.due_minor + r.left_minor - r.settled_minor;
  if (r.due_minor > 0)
    return open > 0
      ? { look: "waits", label: r.settled_minor > 0 ? S.part : S.open }
      : { look: "done", label: S.paid };
  if (r.left_minor === 0) return { look: "done", label: S.done };
  if (r.left_over === "ask_back")
    return open > 0 ? { look: "waits", label: S.ask } : { look: "done", label: S.back };
  return { look: "done", label: r.used_in ? S.used : S.carried };
}
