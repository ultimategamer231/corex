// The restaurant as it is now without internet: the bills of the copy, with what was done on
// this device since. The database makes the same bills later (0008_restaurant.sql, do_order).
import { type OrderLine, type SigningRoom, totalOf } from "@/lib/orders";
import type { BarPart, CopyLine, CopyStay, Work, WorkData } from "./types";

export type BarOrder = {
  id: string;
  /** Null until the server gives it a number. */
  number: string | null;
  place: string;
  at: string;
  lines: (OrderLine & { part: string })[];
  /** How it ended on this device; null while it is open. */
  end: Pick<WorkData["order"], "pay" | "stay"> | null;
};

/** Every bill this device knows, the oldest first. Work that the copy has already changes nothing. */
export function ordersNow(bar: BarPart, work: readonly Work[]): BarOrder[] {
  const menu = new Map(bar.menu.map((m) => [m.id, m]));
  const all = new Map(
    bar.orders.map((o): [string, BarOrder] => [
      o.id,
      {
        id: o.id,
        number: o.number,
        place: o.place,
        at: o.opened_at,
        lines: o.items.map(({ id, item, name, price_minor, count }) => ({
          id,
          name,
          price_minor,
          count,
          part: menu.get(item)?.part ?? "",
        })),
        end: null,
      },
    ]),
  );
  for (const w of work) {
    if (w.kind !== "order") continue;
    const { order: id, place, items, pay, stay } = w.data;
    const order = all.get(id) ?? { id, number: null, place, at: w.at, lines: [], end: null };
    all.set(id, order);
    if (order.end) continue;
    const known = new Set(order.lines.map((l) => l.id));
    order.lines = [
      ...order.lines,
      ...items
        .filter((i) => !known.has(i.id))
        .map((i) => ({
          id: i.id,
          name: menu.get(i.item)?.name ?? "Not on the menu any more",
          price_minor: i.told,
          count: i.count,
          part: menu.get(i.item)?.part ?? "",
        })),
    ];
    if (pay || stay) order.end = { pay, stay };
  }
  return [...all.values()].sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * What a guest put on a room on this device, as lines for the bill of the room. A company pays
 * what is left for the day, without the parts of the menu that are for the guest (bill_order).
 */
export function foodOn(
  order: BarOrder,
  stay: string,
  company: CopyStay["company"],
  left: number,
): CopyLine[] {
  return order.lines.flatMap((l) => {
    const amount = totalOf([l]);
    const what = l.count > 1 ? `${l.count} x ${l.name}` : l.name;
    const theirs =
      company?.food && !company.guest_parts.includes(l.part)
        ? Math.max(0, Math.min(left, amount))
        : 0;
    left -= theirs;
    const line = { kind: "food", stay, night: null, back: false };
    return [
      ...(theirs > 0
        ? [
            {
              ...line,
              id: `${l.id} company`,
              what: theirs < amount ? `${what}, a part` : what,
              amount: theirs,
              company: true,
            },
          ]
        : []),
      ...(theirs < amount || amount === 0
        ? [
            {
              ...line,
              id: l.id,
              what: theirs > 0 ? `${what}, the rest` : what,
              amount: amount - theirs,
            },
          ]
        : []),
    ];
  });
}

/** Rooms that may sign; on the front desk computer without guests who have left since. */
export const signingNow = (bar: BarPart, stays?: readonly CopyStay[]): SigningRoom[] =>
  stays
    ? bar.signing.filter((r) => stays.some((s) => s.id === r.stay && s.status === "in"))
    : bar.signing;

/** The number on the paper until the server has given the real ones: short, from the bill itself. */
export const slipCode = (order: string) => order.replaceAll("-", "").slice(0, 6).toUpperCase();
