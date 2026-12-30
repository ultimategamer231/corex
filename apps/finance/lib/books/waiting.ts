// Work that waits on this device, as entries for its own reports. For showing only: the books
// themselves are written by the server, from what was typed (docs/finance-plan.md).
import { convertAmount } from "@corex/core/money-any";
import type { PackedEntryById } from "./copy";
import type { Waiting } from "./device";
import type { Lists } from "./lists";

/** In the main currency, with the rate that was typed or the latest one; null without one. */
function inMain(
  amount: number,
  currency: string,
  { main, rates }: Lists,
  typed: { rate?: number; divides?: boolean },
): number | null {
  if (currency === main) return amount;
  const known = rates.find((r) => r.currency === currency);
  const rate = typed.rate ?? known?.rate;
  if (!rate) return null;
  const divides = typed.rate ? typed.divides === true : known?.divides === true;
  const sign = amount < 0 ? -1 : 1;
  const text = rate.toFixed(10).replace(/\.?0+$/, "");
  return sign * Number(convertAmount(Math.abs(amount), currency, main, { rate: text, divides }));
}

export function waitingEntries(waiting: readonly Waiting[], lists: Lists): PackedEntryById[] {
  return waiting.flatMap(({ kind, about, data }): PackedEntryById[] => {
    const { profit, currency } = about;
    if (!profit || !currency) return [];
    // An invoice or bill counts on paid basis only when it is paid.
    const onlyBilled = kind === "money" ? 0 : 1;
    return [
      {
        no: 0,
        date: typeof data.date === "string" ? data.date : "",
        kind: "normal",
        what: kind,
        memo: null,
        lines: profit.flatMap(([account, amount]) => {
          const base = inMain(amount, currency, lists, data);
          return base === null ? [] : [[account, base, onlyBilled] as [string, number, 0 | 1]];
        }),
      },
    ];
  });
}
