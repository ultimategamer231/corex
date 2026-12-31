// What the pages about stock read, and the states they show (FIN-54, FIN-105 to FIN-108).
import { rows, selectAll, selectIn } from "@corex/product/queries";
import { words } from "@/words";
import type { Look } from "./doc-state";
import { loadItems, loadOnHand } from "./selling";
import type { Show } from "./show";
import type { FinanceDb } from "./supabase";

const W = words.stock;

/** "12 bags", in the way of the country. */
export const amountOf = (show: Show, quantity: number | string, unit: string | null = null) =>
  W.amount(show.figure(quantity), unit);

export type Goods = {
  id: string;
  name: string;
  code: string | null;
  unit: string | null;
  low: number | null;
  active: boolean;
  quantity: number;
  /** What all of it cost, in the main currency; null for staff. */
  value: number | null;
  /** Ordered and not here yet. */
  coming: number;
};

/** Every item that is counted, by name. `day`: the last day that counts for what it is worth. */
export async function loadGoods(db: FinanceDb, day: string, costs: boolean): Promise<Goods[]> {
  const [items, now, coming] = await Promise.all([
    loadItems(db),
    costs
      ? selectAll((from, to) =>
          db.rpc("stock_on", { p_date: day }).order("item_id").range(from, to),
        ).then(
          (list) =>
            new Map(
              list.map((r) => [r.item_id, { q: Number(r.quantity), value: Number(r.value) }]),
            ),
        )
      : loadOnHand(db).then((m) => new Map([...m].map(([id, q]) => [id, { q, value: null }]))),
    loadExpected(db),
  ]);
  const onWay = new Map<string, number>();
  for (const l of coming)
    if (l.item_id) onWay.set(l.item_id, (onWay.get(l.item_id) ?? 0) + stillComes(l));
  return items
    .filter((i) => i.tracked && (i.active || (now.get(i.id)?.q ?? 0) !== 0))
    .map((i) => ({
      id: i.id,
      name: i.name,
      code: i.code,
      unit: i.unit,
      low: i.low_at === null ? null : Number(i.low_at),
      active: i.active,
      quantity: now.get(i.id)?.q ?? 0,
      value: now.get(i.id)?.value ?? (costs ? 0 : null),
      coming: onWay.get(i.id) ?? 0,
    }));
}

export const isLow = (g: Pick<Goods, "low" | "quantity" | "active">) =>
  g.active && g.low !== null && g.quantity <= g.low;

/** The sign beside an item; null when there is enough, or nobody said what is too little. */
export function goodsState(
  g: Pick<Goods, "low" | "quantity" | "active">,
): { look: Look; label: string } | null {
  if (g.quantity < 0) return { look: "wrong", label: W.below };
  return isLow(g) ? { look: "waits", label: W.low } : null;
}

/** What one costs on average, in the smallest unit; nothing to divide by gives null. */
export const averageOf = (g: Pick<Goods, "quantity" | "value">) =>
  g.value === null || g.quantity <= 0 ? null : Math.round(g.value / g.quantity);

/** The lines of open orders, or of one order whatever its state is. */
export async function loadExpected(db: FinanceDb, order?: string) {
  const list = await selectAll((from, to) =>
    db
      .rpc("goods_expected", order ? { p_order_id: order } : {})
      .order("expected_on", { nullsFirst: false })
      .order("order_id")
      .order("line_no")
      .range(from, to),
  );
  return list.map((l) => ({ ...l, ordered: Number(l.ordered), came: Number(l.came) }));
}
export type Expected = Awaited<ReturnType<typeof loadExpected>>[number];
export const stillComes = (l: Pick<Expected, "ordered" | "came">) =>
  Math.max(0, Math.round((l.ordered - l.came) * 1e4) / 1e4);

/** The orders those lines belong to, the one that is due first at the top. */
export function ordersOf(lines: Expected[]) {
  const orders = new Map<string, Expected[]>();
  for (const l of lines) orders.set(l.order_id, [...(orders.get(l.order_id) ?? []), l]);
  return [...orders.values()].flatMap((list) => {
    const [first] = list;
    if (!first) return [];
    return [
      {
        id: first.order_id,
        number: first.number,
        supplier: first.supplier,
        expected: first.expected_on as string | null,
        lines: list,
        open: list.filter((l) => stillComes(l) > 0).length,
      },
    ];
  });
}

export function orderState(
  o: { status: string; expected_on: string | null; end_reason?: string | null },
  today: string,
): { look: Look; label: string } {
  const S = W.orders;
  if (o.status === "sent")
    return o.expected_on !== null && o.expected_on < today
      ? { look: "wrong", label: S.late }
      : { look: "waits", label: S.states.sent };
  if (o.status === "done") return { look: "done", label: o.end_reason ? S.ended : S.states.done };
  return { look: "quiet", label: o.status === "draft" ? S.states.draft : S.states.cancelled };
}

export type CameLine = {
  id: string;
  item: string | null;
  description: string;
  quantity: number;
  unit: string | null;
  bill: string | null;
};
/** One delivery as everybody who looks after the goods may see it. */
export async function loadDelivery(db: FinanceDb, id: string) {
  const d = await db.rpc("goods_came", { p_id: id }).maybeSingle().then(rows);
  return d && { ...d, lines: (d.lines ?? []) as unknown as CameLine[] };
}

/**
 * How many of each line are still with the customer, or came with a bill and were not sent back.
 * Only lines with goods that are counted are in it.
 */
export async function goodsLeft(
  db: FinanceDb,
  /** The line of the invoice, or of the bill and its delivery, and what it is asked for by. */
  lines: { id: string; from?: string | null }[],
): Promise<Map<string, number>> {
  const by = new Map(lines.map((l) => [l.from ?? l.id, l.id]));
  const moves = await selectIn([...by.keys()], (ids) =>
    db
      .from("stock_moves")
      .select("id, line_id, quantity")
      .in("line_id", ids)
      .in("kind", ["sale", "bill", "delivery"]),
  );
  const back = await selectIn(
    moves.map((m) => m.id),
    (ids) =>
      db
        .from("stock_moves")
        .select("id, origin_id, quantity")
        .in("origin_id", ids)
        .in("kind", ["return", "supplier_return"]),
  );
  const undone = new Set(
    (
      await selectIn(
        back.map((m) => m.id),
        (ids) => db.from("stock_moves").select("origin_id").in("origin_id", ids).eq("kind", "undo"),
      )
    ).map((m) => m.origin_id),
  );
  const out = new Map<string, number>();
  for (const m of moves) {
    const line = by.get(m.line_id ?? "");
    if (!line) continue;
    const gone = back
      .filter((b) => b.origin_id === m.id && !undone.has(b.id))
      .reduce((sum, b) => sum + Math.abs(Number(b.quantity)), 0);
    out.set(line, Math.round((Math.abs(Number(m.quantity)) - gone) * 1e4) / 1e4);
  }
  return out;
}
