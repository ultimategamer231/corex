// Work that waits on this device, as entries for its own reports. For showing only: the books
// themselves are written by the server, from what was typed (docs/finance-plan.md).
import type { OutboxItem } from "@corex/core/offline";
import { multiplyAmount } from "@corex/core/money-any";
import type { PackedEntryById } from "./copy";
import { type Work, WORK_TABLE, workSchema } from "./work";

export type Waiting = { id: string; work: Work; total: number; entry: PackedEntryById };

export function waitingWork(items: readonly OutboxItem[], sales: string): Waiting[] {
  return items.flatMap((item): Waiting[] => {
    const work = item.table === WORK_TABLE ? workSchema.safeParse(item.payload).data : undefined;
    if (!work) return [];
    const entry = (what: string, lines: PackedEntryById["lines"]): PackedEntryById => ({
      no: 0,
      date: work.data.date,
      kind: "normal",
      what,
      memo: null,
      lines,
    });
    if (work.kind === "money") {
      const sign = work.data.kind === "out" ? 1 : -1;
      const lines = work.data.parts.map((p) => [p.account, sign * p.amount, 0] as const);
      return [
        {
          id: item.id,
          work,
          total: work.data.amount,
          entry: entry(
            "money",
            lines.map((l) => [...l]),
          ),
        },
      ];
    }
    const total = work.data.lines.reduce(
      (sum, l) => sum + Number(multiplyAmount(l.price, l.quantity)),
      0,
    );
    return [{ id: item.id, work, total, entry: entry("sales_invoice", [[sales, -total, 1]]) }];
  });
}
