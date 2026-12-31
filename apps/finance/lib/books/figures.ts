// The figures of every report from the copy on this device. Each of them gives what the database
// function of the same name gives for the same entries (packages/db/finance/migrations/0013_reports.sql),
// to the cent: packages/db/test/finance-helpers.ts compares both for every business of the tests (FIN-39).
import { dayBefore, monthEnd, monthStart, yearStart } from "../report/period";
import {
  type Account,
  type Basis,
  type Doc,
  type Docs,
  type Entry,
  type Line,
  type Month,
  monthOf,
  openOf,
  type Overview,
} from "./copy";
import { addEntry, addSums, noSums, plus, type Sums } from "./sums";

type Period = { from: string; to: string };
/** Where the pieces of the copy come from. */
export type Shelf = {
  book: Overview;
  month: (name: string) => Promise<Month>;
  sums: (name: string) => Promise<Sums>;
  docs: (month: string) => Promise<Docs>;
  contacts: ReadonlyMap<string, string>;
  items: ReadonlyMap<string, string>;
  /** Work of this device that has not arrived yet, as entries. */
  waiting?: { entries: Entry[]; docs: Doc[] };
};
export type Side = "customer" | "supplier";
export type OpenDoc = {
  document_id: string;
  contact_id: string | null;
  contact: string | null;
  number: string | null;
  issued: string | null;
  due: string | null;
  late: number;
  currency: string;
  open_minor: number;
  open_base: number;
};
export type LedgerLine = {
  /** Zero is the balance before the first day. */
  line: number;
  entry: number | null;
  date: string;
  what: string | null;
  memo: string | null;
  contact: string | null;
  debit: number;
  credit: number;
  balance: number;
};
export type StatementLine = Omit<LedgerLine, "entry" | "debit" | "credit"> & {
  /** Its number, or its id. */
  entry: number | string | null;
  kind: string | null;
  other_side: string | null;
  money_in: number;
  money_out: number;
};
/** What a customer or supplier was billed and paid. Line 0 is what was open before. */
export type StatedLine = {
  currency: string;
  line: number;
  date: string;
  what: string | null;
  memo: string | null;
  charged: number;
  paid: number;
  open: number;
};
export type Behind = {
  entry: number;
  date: string;
  what: string;
  memo: string | null;
  contact: string | null;
  amount: number;
};

const FIRST = "0001-01-01";
const DAY = 86_400_000;
const byName = (a: string, b: string) => a.localeCompare(b, "en");
/** A minus that never makes "-0". */
const minus = (n: number) => 0 - n;
const profits = (a: Pick<Account, "type"> | undefined) =>
  a?.type === "income" || a?.type === "cost";
const inside = (day: string, p: Period) => day >= p.from && day <= p.to;

export function figures(shelf: Shelf) {
  const { book, contacts, items, waiting = { entries: [], docs: [] } } = shelf;
  const accounts = new Map(book.accounts.map((a) => [a.id, a]));
  const types = new Map(book.accounts.map((a) => [a.id, a.type]));
  const kept = book.accounts.find((a) => a.key === "kept_profit")?.id ?? "";
  const firstOf = (day: string) => yearStart(day, book.business.first_month);
  const nameOf = (id: string | null | undefined) => (id ? (contacts.get(id) ?? null) : null);

  /** The entries of some days. `has`: leaves out months where nothing can be found. */
  async function entries(p: Period, has?: (s: Sums, month: string) => boolean): Promise<Entry[]> {
    const wanted = book.months.filter((m) => m >= monthOf(p.from) && m <= monthOf(p.to));
    const parts = await Promise.all(
      wanted.map(async (m) => (has && !has(await shelf.sums(m), m) ? [] : shelf.month(m))),
    );
    return [...parts.flat(), ...waiting.entries].filter((e) => inside(e.date, p));
  }

  /** Whole months from their sums; only a month that is cut in the middle is read. */
  async function sums(p: Period): Promise<Sums> {
    const all = noSums();
    if (p.from > p.to) return all;
    const wanted = book.months.filter((m) => m >= monthOf(p.from) && m <= monthOf(p.to));
    const whole = (m: string) => `${m}-01` >= p.from && monthEnd(`${m}-01`) <= p.to;
    const parts = await Promise.all(
      wanted.map(async (m) => {
        if (whole(m)) return shelf.sums(m);
        const part = noSums();
        for (const e of await shelf.month(m)) if (inside(e.date, p)) addEntry(part, e, types);
        return part;
      }),
    );
    for (const part of parts) addSums(all, part);
    for (const e of waiting.entries) if (inside(e.date, p)) addEntry(all, e, types);
    return all;
  }

  async function profitAndLoss(p: Period, basis: Basis): Promise<Map<string, number>> {
    const { a } = await sums(p);
    const found = new Map<string, number>();
    for (const [id, [billed, paid]] of Object.entries(a)) {
      const type = types.get(id);
      const amount = basis === "billed" ? billed : paid;
      if (amount !== 0 && (type === "income" || type === "cost"))
        found.set(id, type === "income" ? minus(amount) : amount);
    }
    return found;
  }

  async function basisDifference(p: Period) {
    const [{ d }, billed, paid] = await Promise.all([
      sums(p),
      profitAndLoss(p, "billed"),
      profitAndLoss(p, "paid"),
    ]);
    const profit = (of: Map<string, number>) =>
      [...of].reduce((sum, [id, n]) => (types.get(id) === "income" ? sum + n : sum - n), 0);
    return {
      billed: profit(billed),
      paid: profit(paid),
      invoices_billed: d[0],
      invoices_paid: d[1],
      bills_billed: d[2],
      bills_paid: d[3],
      rates: d[4],
      salaries_billed: d[5],
      salaries_paid: d[6],
      spread: d[7],
      // A copy from before grants has no such number.
      grants: d[8] ?? 0,
    };
  }

  const yearEndAmounts = async (p: Period) =>
    new Map(Object.entries((await sums(p)).y).filter(([, n]) => n !== 0));

  /** What was earned in earlier years belongs to what was kept, without an entry. */
  async function balancesOn(day: string): Promise<Map<string, number>> {
    const first = firstOf(day);
    const [before, year] = await Promise.all([
      sums({ from: FIRST, to: dayBefore(first) }),
      sums({ from: first, to: day }),
    ]);
    const found = new Map<string, number>();
    const add = (id: string, n: number) => found.set(id, plus(found.get(id) ?? 0, n));
    for (const [id, [n]] of Object.entries(before.a)) add(profits(accounts.get(id)) ? kept : id, n);
    for (const [id, [n]] of Object.entries(year.a)) add(id, n);
    return new Map([...found].filter(([, n]) => n !== 0));
  }

  /** On the first day of a business year, what was earned and spent starts at zero again. */
  async function yearSteps(p: Period) {
    const steps: { day: string; account: string; amount: number }[] = [];
    for (let day = monthStart(p.from); day <= p.to; day = monthStart(day, 1)) {
      if (day < p.from || firstOf(day) !== day) continue;
      const { a } = await sums({ from: monthStart(day, -12), to: dayBefore(day) });
      let all = 0;
      for (const [id, [n]] of Object.entries(a)) {
        if (n === 0 || !profits(accounts.get(id))) continue;
        steps.push({ day, account: id, amount: minus(n) });
        all = plus(all, n);
      }
      if (all !== 0) steps.push({ day, account: kept, amount: all });
    }
    return steps;
  }

  async function ledgerAccounts(p: Period) {
    const [before, moved, steps] = await Promise.all([
      balancesOn(dayBefore(p.from)),
      sums(p),
      yearSteps(p),
    ]);
    const found = new Map<
      string,
      { before: number; debit: number; credit: number; after: number }
    >();
    const add = (id: string, balance: number, debit: number, credit: number) => {
      const old = found.get(id) ?? { before: 0, debit: 0, credit: 0, after: 0 };
      found.set(id, {
        before: old.before + balance,
        debit: old.debit + debit,
        credit: old.credit + credit,
        after: old.after + balance + debit - credit,
      });
    };
    for (const [id, n] of before) add(id, n, 0, 0);
    for (const [id, [, , , debit, credit]] of Object.entries(moved.a))
      if (debit !== 0 || credit !== 0) add(id, 0, debit, credit);
    for (const s of steps) add(s.account, 0, Math.max(s.amount, 0), Math.max(-s.amount, 0));
    return found;
  }

  async function ledgerLines(account: string, p: Period): Promise<LedgerLine[]> {
    const [before, found, steps] = await Promise.all([
      balancesOn(dayBefore(p.from)),
      entries(p, (s) => account in s.a),
      yearSteps(p),
    ]);
    type Move = Omit<LedgerLine, "line" | "balance"> & { no: number };
    const moves: Move[] = [
      ...steps
        .filter((s) => s.account === account)
        .map(({ day, amount }) => ({
          no: 0,
          entry: null,
          date: day,
          what: "new_year",
          memo: null,
          contact: null,
          debit: Math.max(amount, 0),
          credit: Math.max(-amount, 0),
        })),
      ...found.flatMap((e) =>
        e.lines
          .filter((l) => l.account === account && l.base !== 0)
          .map((l) => ({
            no: e.no,
            entry: e.no,
            date: e.date,
            what: e.what,
            memo: l.memo ?? e.memo,
            contact: nameOf(l.contact),
            debit: Math.max(l.base, 0),
            credit: Math.max(-l.base, 0),
          })),
      ),
    ];
    let balance = before.get(account) ?? 0;
    const start: LedgerLine = {
      line: 0,
      entry: null,
      date: p.from,
      what: null,
      memo: null,
      contact: null,
      debit: 0,
      credit: 0,
      balance,
    };
    return [
      start,
      ...moves.sort(inOrder).map(({ no: _no, ...m }, i) => {
        balance = plus(balance, m.debit - m.credit);
        return { ...m, line: i + 1, balance };
      }),
    ];
  }

  /** One cash box, bank or mobile money in its own currency. */
  async function accountStatement(account: string, p: Period): Promise<StatementLine[]> {
    const own = (l: Line) => (l.currency ? (l.minor ?? 0) : l.base);
    const [before, found] = await Promise.all([
      sums({ from: FIRST, to: dayBefore(p.from) }),
      entries(p, (s) => account in s.a),
    ]);
    let balance = before.a[account]?.[2] ?? 0;
    const names = (e: Entry) =>
      [
        ...new Set(
          e.lines
            .filter((l) => l.account !== account && !l.onlyBilled)
            .map((l) => accounts.get(l.account)?.name ?? ""),
        ),
      ]
        .sort(byName)
        .join(", ") || null;
    const lines = found.sort(inOrder).flatMap((e) =>
      e.lines
        .filter((l) => l.account === account && own(l) !== 0)
        .map((l) => ({
          entry: e.no,
          date: e.date,
          kind: e.kind,
          what: e.what,
          memo: e.memo,
          contact: contactOf(e),
          other_side: names(e),
          money_in: Math.max(own(l), 0),
          money_out: Math.max(-own(l), 0),
        })),
    );
    return [
      {
        line: 0,
        entry: null,
        date: p.from,
        kind: null,
        what: null,
        memo: null,
        contact: null,
        other_side: null,
        money_in: 0,
        money_out: 0,
        balance,
      },
      ...lines.map((l, i) => {
        balance = plus(balance, l.money_in - l.money_out);
        return { ...l, line: i + 1, balance };
      }),
    ];
  }
  const contactOf = (e: Entry): string | null =>
    e.lines
      .flatMap((l) => nameOf(l.contact) ?? [])
      .sort(byName)
      .at(0) ?? null;

  /** One customer or supplier, each currency by itself; what was taken back on the same day is left out. */
  async function contactStatement(contact: string, p: Period, side: Side): Promise<StatedLine[]> {
    const sign = side === "supplier" ? -1 : 1;
    const keys =
      side === "supplier" ? ["suppliers", "supplier_deposits"] : ["customers", "customer_credit"];
    const wanted = new Set(
      book.accounts.filter((a) => keys.includes(a.key ?? "")).map((a) => a.id),
    );
    const billed = new Set(
      (await documents(side))
        .filter((d) => d.contact === contact)
        .flatMap((d) => d.moves.map(([date]) => monthOf(date))),
    );
    const credit = book.accounts.find((a) => a.key === keys[1])?.id ?? "";
    const found = await entries(
      { from: FIRST, to: p.to },
      (s, m) => billed.has(m) || credit in s.a,
    );
    const byNo = new Map(found.map((e) => [e.no, e]));
    const undone = new Set(
      found.flatMap((e) => (e.k && byNo.get(e.k)?.date === e.date ? [e.no, e.k] : [])),
    );
    const moves = found
      .filter((e) => !undone.has(e.no))
      .sort(inOrder)
      .flatMap((e) => {
        const by = new Map<string, number>();
        for (const l of e.lines) {
          const own = l.currency ? (l.minor ?? 0) : l.base;
          if (l.contact !== contact || !wanted.has(l.account) || own === 0) continue;
          const code = l.currency ?? book.business.currency;
          by.set(code, plus(by.get(code) ?? 0, sign * own));
        }
        return [...by]
          .filter(([, n]) => n !== 0)
          .map(([currency, amount]) => ({
            currency,
            amount,
            date: e.date,
            what: e.what,
            memo: e.memo,
          }));
      });
    return [...new Set(moves.map((m) => m.currency))].sort().flatMap((currency) => {
      const own = moves.filter((m) => m.currency === currency);
      let open = own.filter((m) => m.date < p.from).reduce((sum, m) => sum + m.amount, 0);
      return [
        { currency, line: 0, date: p.from, what: null, memo: null, charged: 0, paid: 0, open },
        ...own
          .filter((m) => m.date >= p.from)
          .map(({ amount, ...m }, i) => {
            open += amount;
            return {
              ...m,
              line: i + 1,
              charged: Math.max(amount, 0),
              paid: Math.max(-amount, 0),
              open,
            };
          }),
      ];
    });
  }

  const cashFlow = async (p: Period) =>
    Object.entries((await sums(p)).c)
      .filter(([, n]) => n !== 0)
      .map(([name, amount]) => {
        const [part = "", account_id = ""] = name.split(" ");
        return { part, account_id, amount };
      });

  /** Income and costs month by month. */
  async function profitMonths(p: Period, basis: Basis) {
    const months = new Set([...book.months, ...waiting.entries.map((e) => monthOf(e.date))]);
    const wanted = [...months].filter((m) => m >= monthOf(p.from) && m <= monthOf(p.to)).sort();
    return Promise.all(
      wanted.map(async (month) => {
        const [first, last] = [`${month}-01`, monthEnd(`${month}-01`)];
        const found = await profitAndLoss(
          { from: first < p.from ? p.from : first, to: last > p.to ? p.to : last },
          basis,
        );
        const sum = (type: string) =>
          [...found].reduce((all, [id, n]) => (types.get(id) === type ? all + n : all), 0);
        return { month, income: sum("income"), costs: sum("cost") };
      }),
    );
  }

  /** Every invoice or bill, with what waits on this device. */
  async function documents(side?: Side): Promise<Doc[]> {
    const parts = await Promise.all(book.docMonths.map((m) => shelf.docs(m)));
    const all = new Map(parts.flatMap((part) => Object.entries(part)));
    for (const doc of waiting.docs) {
      const old = all.get(doc.id);
      // A payment of an invoice that this copy does not have.
      if (!old && !doc.issued) continue;
      const moves = [...(old?.moves ?? []), ...doc.moves];
      // What is paid to the last cent is worth nothing any more, whatever the rate was.
      const left = openOf({ ...doc, moves }, "9999-12-31");
      const last = doc.moves.at(-1);
      if (old && left.minor === 0 && left.base !== 0 && last)
        moves.push([last[0], 0, 0 - left.base, last[3], last[4]]);
      all.set(doc.id, { ...(old ?? doc), moves });
    }
    return [...all.values()].filter(
      (d) => !side || (d.kind === "bill" ? "supplier" : "customer") === side,
    );
  }

  async function openOn(day: string, side: Side): Promise<OpenDoc[]> {
    const sign = side === "supplier" ? minus : (n: number) => n;
    const found = (await documents(side)).flatMap((d) => {
      const open = openOf(d, day);
      if (open.minor === 0 && open.base === 0) return [];
      return [
        {
          document_id: d.id,
          contact_id: d.contact,
          contact: nameOf(d.contact) ?? d.name,
          number: d.number,
          issued: d.issued,
          due: d.due,
          late: d.due ? Math.max(0, (Date.parse(day) - Date.parse(d.due)) / DAY) : 0,
          currency: open.currency,
          open_minor: sign(open.minor),
          open_base: sign(open.base),
        },
      ];
    });
    return found.sort(
      (a, b) =>
        (a.due ?? "").localeCompare(b.due ?? "") || a.document_id.localeCompare(b.document_id),
    );
  }

  async function salesBy(p: Period, basis: Basis, by: "item" | "contact") {
    const { k, i } = await sums(p);
    const names = by === "item" ? items : contacts;
    return Object.entries(by === "item" ? i : k).flatMap(([id, [billed, paid, count]]) => {
      const amount = basis === "billed" ? billed : paid;
      const quantity = basis === "billed" ? count : null;
      if (amount === 0 && !quantity) return [];
      return [{ id: id || null, name: names.get(id) ?? null, quantity, amount }];
    });
  }

  async function taxSummary(p: Period) {
    return Object.entries((await sums(p)).t)
      .filter(([, n]) => n.some((x) => x !== 0))
      .map(([name, [net, tax, cost]]) => {
        const [side = "", rate = "", other] = name.split(" ");
        const known = book.rates[rate];
        return {
          side,
          tax_rate_id: rate || null,
          source: other === "1" ? "other" : null,
          name: known?.name ?? null,
          percent: known?.percent ?? null,
          net,
          tax,
          cost,
        };
      })
      .sort(
        (a, b) =>
          (a.side === b.side ? 0 : a.side === "sold" ? -1 : 1) ||
          (b.percent ?? -1) - (a.percent ?? -1) ||
          (a.tax_rate_id ?? "~").localeCompare(b.tax_rate_id ?? "~") ||
          (a.source ?? "").localeCompare(b.source ?? ""),
      );
  }

  /** What stands behind a number (FIN-30), the newest first. */
  async function entriesBehind(
    report: string,
    id: string | null,
    p: Period,
    basis: Basis,
    part?: string | null,
  ): Promise<Behind[]> {
    const first = firstOf(p.to);
    const counts = (l: Line) => basis === "billed" || !l.onlyBilled;
    const sum = (list: readonly number[]) => list.reduce(plus, 0);
    const without = (e: Entry) =>
      part === "without_year_end" &&
      e.kind === "year_end" &&
      e.date >= (report === "profit" ? p.from : first);
    let found: Entry[] = [];
    let amount: (e: Entry) => number = () => 0;
    if (report === "profit" && id) {
      const sign = types.get(id) === "income" ? minus : (n: number) => n;
      found = await entries(p, (s) => id in s.a);
      amount = (e) =>
        sign(
          sum([
            ...e.lines.filter((l) => l.account === id && counts(l)).map((l) => l.base),
            ...(basis === "paid" ? (e.p ?? []).filter(([a]) => a === id).map(([, n]) => n) : []),
          ]),
        );
    } else if (report === "balance" && id) {
      const own = accounts.get(id);
      const sign = own?.type === "asset" || own?.type === "cost" ? (n: number) => n : minus;
      const where = (e: Entry, l: Line) =>
        profits(accounts.get(l.account)) && e.date < first ? kept : l.account;
      found = await entries({ from: FIRST, to: p.to }, (s) => id === kept || id in s.a);
      amount = (e) => sign(sum(e.lines.filter((l) => where(e, l) === id).map((l) => l.base)));
    } else if (report === "cash" && id) {
      found = await entries(p, (s) => `${part} ${id}` in s.c);
      amount = (e) =>
        sum((e.c ?? []).filter(([at, a]) => at === part && a === id).map(([, , n]) => n));
    } else if (report === "sales_customer" || report === "sales_item") {
      const at = report === "sales_customer" ? 0 : 1;
      found = await entries(p, (s) => (id ?? "") in (at === 0 ? s.k : s.i));
      amount = (e) =>
        sum(
          ((basis === "paid" ? e.q : undefined) ?? e.s ?? [])
            .filter((x) => x[at] === id)
            .map((x) => x[3]),
        );
    } else if (report === "customers" || report === "suppliers") {
      const sign = report === "suppliers" ? minus : (n: number) => n;
      const doc = (await documents()).find((d) => d.id === id);
      const by = new Map<number, number>();
      for (const [date, , base, no] of doc?.moves ?? [])
        if (date <= p.to) by.set(no, plus(by.get(no) ?? 0, base));
      const months = new Set(doc?.moves.map(([date]) => monthOf(date)));
      found = (await entries({ from: FIRST, to: p.to }, (_s, m) => months.has(m))).filter((e) =>
        by.has(e.no),
      );
      amount = (e) => sign(by.get(e.no) ?? 0);
    }
    return found
      .filter((e) => !without(e))
      .map((e) => ({
        entry: e.no,
        date: e.date,
        what: e.what,
        memo: e.memo,
        contact: contactOf(e),
        amount: amount(e),
      }))
      .filter((e) => e.amount !== 0)
      .sort((a, b) => b.date.localeCompare(a.date) || b.entry - a.entry);
  }

  return {
    chart: () => Promise.resolve(book.accounts),
    entries,
    documents,
    contactOf,
    nameOf,
    profitAndLoss,
    basisDifference,
    yearEndAmounts,
    balancesOn,
    cashFlow,
    profitMonths,
    openOn,
    salesBy,
    taxSummary,
    ledgerAccounts,
    ledgerLines,
    accountStatement,
    contactStatement,
    entriesBehind,
  };
}
export type Figures = ReturnType<typeof figures>;

/** Work that waits on this device has no number yet: it counts from here, after all others. */
export const WAITING_NO = 1_000_000_000;
export const inOrder = (a: { date: string; no: number }, b: { date: string; no: number }) =>
  a.date.localeCompare(b.date) || a.no - b.no;
