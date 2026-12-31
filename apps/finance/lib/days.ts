import { rows, selectAll } from "@corex/product/queries";
import type { FinanceDb } from "./supabase";
import type { words } from "@/words";

type Words = typeof words.days;

/** One day as the other system sent it; the database checked it (check_day_message). */
export type DayMessage = {
  sales: {
    group: string;
    net_minor: number;
    tax_code?: string | null;
    tax_minor?: number | null;
  }[];
  received: { way: keyof Words["ways"]; name: string; amount_minor: number }[];
  rounding_minor?: number | null;
  cash_difference_minor?: number | null;
  cost_of_goods_minor?: number | null;
};

export type DayState = keyof Words["states"];
export const stateOf = (d: { status: string; waits_for: string | null }) =>
  (d.waits_for ?? d.status) as DayState;
export const lookOf = (state: DayState) =>
  state === "booked" ? "done" : state === "replaced" ? "quiet" : "waits";

export type DayName = { kind: "group" | "way" | "tax"; code: string; chosen: string | null };

/** Every name a shop has used, with the account it belongs to, or none yet. */
export async function loadNames(db: FinanceDb, shopId: string): Promise<DayName[]> {
  const [placed, open] = await Promise.all([
    selectAll((from, to) =>
      db
        .from("day_accounts")
        .select("kind, code, account_id, tax_id")
        .eq("shop_id", shopId)
        .order("kind")
        .order("code")
        .range(from, to),
    ),
    selectAll((from, to) =>
      db
        .from("day_names_open")
        .select("kind, code")
        .eq("shop_id", shopId)
        .order("kind")
        .order("code")
        .range(from, to),
    ),
  ]);
  return [
    ...open.map((n) => ({ kind: n.kind, code: n.code, chosen: null })),
    ...placed.map((n) => ({ kind: n.kind, code: n.code, chosen: n.account_id ?? n.tax_id })),
  ] as DayName[];
}

export const loadShop = (db: FinanceDb, id: string) =>
  db
    .from("day_shops")
    .select("id, system, name, currency, book_goods, branch_id")
    .eq("id", id)
    .maybeSingle()
    .then(rows);
