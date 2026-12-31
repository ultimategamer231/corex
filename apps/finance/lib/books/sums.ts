// What entries come to: the same few sums for a month, for a part of one and for work that still
// waits on this device, so every report on a device is made from them (FIN-39). Pure functions.
import type { Entry } from "./copy";

export type Sums = {
  /**
   * For each account in the main currency, debit above zero: all entries, those that count on
   * paid basis, and the same in the account's own currency; then what came on each side.
   */
  a: Record<string, [billed: number, paid: number, own: number, debit: number, credit: number]>;
  /** What the outside accountant booked at the end of a year. */
  y: Record<string, number>;
  /** Cash flow: "part account". */
  c: Record<string, number>;
  /** Sales by customer and by product ("" without one): invoice basis, paid basis, quantity. */
  k: Record<string, [billed: number, paid: number, quantity: number | null]>;
  i: Record<string, [billed: number, paid: number, quantity: number | null]>;
  /** Tax: "side rate other". */
  t: Record<string, [net: number, tax: number, cost: number]>;
  /** Why the two bases differ: invoices sent and paid, bills received and paid, exchange rates, salaries, costs moved to other months, and grants that wait to be spent. */
  d: [
    invoicesBilled: number,
    invoicesPaid: number,
    billsBilled: number,
    billsPaid: number,
    rates: number,
    salariesBilled: number,
    salariesPaid: number,
    spread: number,
    grants: number,
  ];
};
export const noSums = (): Sums => ({
  a: {},
  y: {},
  c: {},
  k: {},
  i: {},
  t: {},
  d: [0, 0, 0, 0, 0, 0, 0, 0, 0],
});

export const plus = (a: number, b: number): number => {
  const sum = a + b;
  if (!Number.isSafeInteger(sum)) throw new Error("The amount is too large");
  return sum;
};
/** Quantities have four digits after the point. */
const more = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : Math.round((a + b) * 10_000) / 10_000;

type Sold = Sums["k"];
function addSold(into: Sold, id: string, at: 0 | 1, quantity: number | null, amount: number) {
  const [billed, paid, count] = into[id] ?? [0, 0, null];
  into[id] =
    at === 0
      ? [plus(billed, amount), paid, more(count, quantity)]
      : [billed, plus(paid, amount), count];
}

/** `types`: what kind each account is. */
export function addEntry(sums: Sums, entry: Entry, types: ReadonlyMap<string, string>): void {
  const { a, y, c, k, i, t, d } = sums;
  const profits = (account: string) => /^(income|cost)$/.test(types.get(account) ?? "");
  const why =
    entry.what === "sales_invoice" || entry.what === "credit_note"
      ? 0
      : entry.what === "bill" || entry.what === "supplier_note"
        ? 2
        : entry.what === "payroll"
          ? 5
          : entry.what === "spread" || entry.what === "by_hand"
            ? 7
            : 4;
  for (const l of entry.lines) {
    const own = l.currency ? (l.minor ?? 0) : l.base;
    const [billed, paid, minor, debit, credit] = a[l.account] ?? [0, 0, 0, 0, 0];
    a[l.account] = [
      plus(billed, l.base),
      plus(paid, l.onlyBilled ? 0 : l.base),
      plus(minor, own),
      plus(debit, Math.max(l.base, 0)),
      plus(credit, Math.max(-l.base, 0)),
    ];
    if (entry.kind === "year_end") y[l.account] = plus(y[l.account] ?? 0, l.base);
    // Of invoices and rates what was earned counts, of everything else the cost.
    if (!l.onlyBilled || !profits(l.account)) continue;
    // Only what moves the income of a grant to its own time names the grant as its document.
    if (l.doc) d[8] = plus(d[8], 0 - l.base);
    else d[why] = plus(d[why], why === 0 || why === 4 ? 0 - l.base : l.base);
  }
  for (const [account, base, of] of entry.p ?? []) {
    const [billed, paid, ...rest] = a[account] ?? [0, 0, 0, 0, 0];
    a[account] = [billed, plus(paid, base), ...rest];
    if (!profits(account)) continue;
    if (of === 1) d[1] = plus(d[1], 0 - base);
    else if (of === 2) d[6] = plus(d[6], base);
    else d[3] = plus(d[3], base);
  }
  for (const [part, account, amount] of entry.c ?? []) {
    const name = `${part} ${account}`;
    c[name] = plus(c[name] ?? 0, amount);
  }
  for (const [at, list] of [
    [0, entry.s],
    [1, entry.q ?? entry.s],
  ] as const)
    for (const [contact, item, quantity, amount] of list ?? []) {
      addSold(k, contact ?? "", at, quantity, amount);
      addSold(i, item ?? "", at, quantity, amount);
    }
  for (const [side, rate, other, net, tax, cost] of entry.t ?? []) {
    const name = `${side} ${rate ?? ""} ${other}`;
    const [n, x, z] = t[name] ?? [0, 0, 0];
    t[name] = [plus(n, net), plus(x, tax), plus(z, cost)];
  }
}

/** Adds the second to the first. */
export function addSums(into: Sums, from: Sums): void {
  for (const [id, more] of Object.entries(from.a)) {
    const [b = 0, p = 0, o = 0, d = 0, c = 0] = into.a[id] ?? [];
    into.a[id] = [
      plus(b, more[0]),
      plus(p, more[1]),
      plus(o, more[2]),
      plus(d, more[3]),
      plus(c, more[4]),
    ];
  }
  for (const part of ["y", "c"] as const)
    for (const [id, n] of Object.entries(from[part])) into[part][id] = plus(into[part][id] ?? 0, n);
  for (const part of ["k", "i"] as const)
    for (const [id, [billed, paid, quantity]] of Object.entries(from[part])) {
      const [b, p, q] = into[part][id] ?? [0, 0, null];
      into[part][id] = [plus(b, billed), plus(p, paid), more(q, quantity)];
    }
  for (const [id, [net, tax, cost]] of Object.entries(from.t)) {
    const [n, x, z] = into.t[id] ?? [0, 0, 0];
    into.t[id] = [plus(n, net), plus(x, tax), plus(z, cost)];
  }
  from.d.forEach((n, at) => {
    into.d[at] = plus(into.d[at] ?? 0, n);
  });
}
