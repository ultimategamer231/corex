// Work that waits on this device, as entries for its own reports. For showing only: the books
// themselves are written by the server, from what was typed (docs/finance-plan.md).
import { convertAmount } from "@corex/core/money-any";
import type { Doc, Entry, Line, Overview } from "./copy";
import type { Waiting } from "./device";
import { WAITING_NO } from "./figures";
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

type Part = { account: string; base: number; own?: number; billed?: boolean; doc?: string };
type Uses = { invoice: string; amount: number }[];
type Typed = { item?: string | null }[];

/**
 * Both sides of every piece of work, as the server is likely to book it: money, invoices, bills,
 * payments and counted cash. What of it is tax goes to the tax account. The tax summary, and sales
 * that count when they are paid, wait for the server.
 */
export function waitingWork(
  waiting: readonly Waiting[],
  lists: Lists,
  book: Pick<Overview, "accounts">,
): { entries: Entry[]; docs: Doc[]; count: number } {
  const byKey = new Map(book.accounts.map((a) => [a.key, a.id]));
  const byId = new Map(book.accounts.map((a) => [a.id, a]));
  const at = (key: string) => byKey.get(key) ?? "";
  const docs: Doc[] = [];
  const entries: Entry[] = [];
  let count = 0;
  for (const w of waiting) {
    const { kind, about, data } = w;
    const { total, currency, place, moves = 0, profit = [], finish } = about;
    if (kind === "contact" || kind === "quote" || finish === false) continue;
    if (total === undefined || !currency) continue;
    const base = (n: number) => inMain(n, currency, lists, data);
    const date = typeof data.date === "string" ? data.date : "";
    const contact = typeof data.contact === "string" ? data.contact : undefined;
    const no = WAITING_NO + w.seq;
    const billed = kind === "invoice" || kind === "bill";
    const parts: Part[] = [];
    const put = (account: string, own: number, more: Partial<Part> = {}): boolean => {
      const value = base(own);
      if (value === null || !account) return false;
      if (value !== 0) parts.push({ account, base: value, own, ...more });
      return true;
    };
    const doc = (d: Partial<Doc> & { id: string }, moved: Doc["moves"][number]) =>
      docs.push({
        kind: kind === "bill" ? "bill" : "invoice",
        number: null,
        contact: contact ?? null,
        name: null,
        issued: null,
        due: null,
        currency,
        total: null,
        status: "issued",
        ...d,
        moves: [moved],
      });
    let known = true;
    let other = at(kind === "bill" || about.side === "out" ? "tax_paid" : "tax_collected");
    if (place) known = put(place, moves);
    if (kind === "payment") {
      const uses = data.uses as Uses;
      for (const use of uses) {
        const open = lists.selling?.open.find((o) => o.id === use.invoice);
        const code = open?.currency ?? currency;
        const value = inMain(use.amount, code, lists, code === currency ? data : {});
        if (value === null) known = false;
        else {
          parts.push({ account: at("customers"), base: -value, doc: use.invoice });
          doc({ id: use.invoice }, [date, -use.amount, -value, no, code]);
        }
      }
      other = at("customer_credit");
    } else if (kind === "count") other = at("cash_difference");
    else if (billed) {
      const sign = kind === "invoice" ? 1 : -1;
      known = put(at(kind === "invoice" ? "customers" : "suppliers"), sign * total, { doc: w.id });
      const value = base(sign * total) ?? 0;
      const due = typeof data.due === "string" ? data.due : null;
      const number = w.doc?.number ?? (typeof data.number === "string" ? data.number : null);
      doc({ id: w.id, issued: date, due, number, total }, [
        date,
        sign * total,
        value,
        no,
        currency,
      ]);
    }
    for (const [account, amount] of profit) known = put(account, amount, { billed }) && known;
    const left = parts.reduce((sum, p) => sum + p.base, 0);
    if (left !== 0) parts.push({ account: other, base: -left });
    if (!known || !date || parts.some((p) => !p.account)) continue;
    count += 1;
    const lines = parts.map((p): Line => {
      const own = byId.get(p.account)?.currency;
      return {
        account: p.account,
        base: p.base,
        onlyBilled: p.billed === true,
        ...(own && own !== lists.main && p.own !== undefined
          ? { minor: p.own, currency: own }
          : {}),
        ...(p.doc ? { doc: p.doc } : {}),
        ...(contact ? { contact } : {}),
      };
    });
    const sales = profit.flatMap(
      ([account, amount], i): [string | null, string | null, number | null, number][] => {
        const own = byId.get(account);
        if (own?.type !== "income" || own.section !== "sales") return [];
        const item = (data.lines as Typed | undefined)?.[i]?.item ?? null;
        return [[contact ?? null, item, null, 0 - (base(amount) ?? 0)]];
      },
    );
    entries.push({
      no,
      date,
      kind: "normal",
      what:
        { invoice: "sales_invoice", bill: "bill", count: "cash_count" }[
          kind as "invoice" | "bill" | "count"
        ] ?? "money",
      memo: typeof data.memo === "string" && data.memo ? data.memo : null,
      lines,
      ...(place
        ? {
            c: lines
              .filter((l) => l.account !== place)
              .map((l): [string, string, number] => ["daily", l.account, 0 - l.base]),
          }
        : {}),
      ...(sales.length > 0 ? { s: sales, ...(billed ? { q: [] } : {}) } : {}),
    });
  }
  return { entries, docs, count };
}
