// The reports of the business (FIN-73 to FIN-84). The database adds everything up from the
// ledger; this puts the figures in the order people read them.
import { rows, selectAll } from "@corex/product/queries";
import type { Period } from "@corex/product/report-table";
import { words } from "@/words";
import type { Business } from "./business";
import { loadAccounts } from "./finance";
import { monthOf, monthsBetween } from "./ledger";
import type { Show } from "./show";
import type { FinanceDb } from "./supabase";
import { yearStart } from "./report/period";
import { profitBy } from "./report/profit";
import { type Basis, CHOICES, choicesOf, type ReportRequest } from "./report-request";
import {
  type Column,
  fileName,
  money,
  type Row,
  type Sheet,
  some,
  type Value,
} from "./report/sheet";

const W = words.reports;
type Context = {
  db: FinanceDb;
  request: ReportRequest;
  business: Business;
  show: Show;
};
type Section = keyof typeof W.sections;
type Account = {
  id: string;
  code: string;
  name: string;
  type: "asset" | "liability" | "equity" | "income" | "cost";
  section: string;
  key: string | null;
};

export const loadChart = async (db: FinanceDb) =>
  (await selectAll((from, to) =>
    db
      .from("chart_accounts")
      .select("id, code, name, type, section, key")
      .order("code")
      .order("id")
      .range(from, to),
  )) as Account[];

/** The page that lists the entries behind a figure. */
export function behind(
  request: ReportRequest,
  id: string | null,
  period: Period,
  part?: string,
): string {
  const query = new URLSearchParams({ id: id ?? "none", from: period.from, to: period.to });
  if (CHOICES[request.kind].basis) query.set("basis", request.basis);
  if (part) query.set("part", part);
  if (request.withoutYearEnd) query.set("yearend", "without");
  return `/reports/${request.kind}/entries?${query.toString()}`;
}

const nothing = (p: [number, number]) => p[0] === 0 && p[1] === 0;
const line = (cells: Value[], links?: (string | null)[]): Row => ({
  look: "line",
  cells,
  ...(links ? { links } : {}),
});
/** A heading over the whole width. */
const head = (label: string, columns: Column[]): Row => ({
  look: "head",
  cells: columns.map((_c, i) => (i === 0 ? label : null)),
});

/** How much more or less it is than before, in percent; nothing when there was nothing. */
const changed = (now: number, before: number): Value =>
  before === 0 ? null : { percent: ((now - before) / Math.abs(before)) * 100 };

/** Figures of a period beside those it is compared with, and the difference. */
class Beside {
  constructor(
    private readonly request: ReportRequest,
    private readonly show: Show,
    private readonly own: string,
  ) {}
  columns(first: string): Column[] {
    const { other } = this.request;
    const { kind } = this.request;
    const label = (p: Period) =>
      kind === "balance"
        ? this.show.day(p.to)
        : W.between(this.show.day(p.from), this.show.day(p.to));
    return [
      { label: first, kind: "text" },
      { label: other ? label(this.request.period) : this.own, kind: "money" },
      ...(other
        ? ([
            { label: label(other), kind: "money" },
            { label: W.change, kind: "money", wide: true },
            { label: W.changePart, kind: "share", wide: true },
          ] as Column[])
        : []),
    ];
  }
  cells(now: number, before: number): Value[] {
    return this.request.other
      ? [money(now), money(before), money(now - before), changed(now, before)]
      : [money(now)];
  }
  row(
    look: Row["look"],
    label: string,
    now: number,
    before: number,
    link?: (p: Period) => string,
  ): Row {
    const { period, other } = this.request;
    return {
      look,
      cells: [label, ...this.cells(now, before)],
      ...(link ? { links: [null, link(period), other ? link(other) : null, null, null] } : {}),
    };
  }
}

type Figures = [now: Map<string, number>, before: Map<string, number>];
const sumOf = (accounts: readonly { id: string }[], figures: Map<string, number>) =>
  accounts.reduce((sum, a) => sum + (figures.get(a.id) ?? 0), 0);

async function twice(
  request: ReportRequest,
  read: (p: Period) => Promise<Map<string, number>>,
): Promise<Figures> {
  const { period, other } = request;
  return Promise.all([read(period), other ? read(other) : new Map<string, number>()]);
}

/** Says for what time, how invoices count, and the currency. */
function aboutOf({ request, business, show }: Context, basis = false): Pick<Sheet, "when" | "how"> {
  const { period, kind } = request;
  const day = ["balance", "trial", "owed", "owing"].includes(kind);
  return {
    when: day ? W.on(show.day(period.to)) : W.between(show.day(period.from), show.day(period.to)),
    how: [
      W.inCurrency(business.main_currency),
      ...(basis ? [W.basisAbout[request.basis]] : []),
      ...(request.withoutYearEnd ? [words.closing.withoutAbout] : []),
    ].join(", "),
  };
}

const base = (c: Context, about: Pick<Sheet, "when" | "how">) => ({
  slug: fileName(W.names[c.request.kind]),
  title: W.names[c.request.kind],
  ...about,
  currency: c.business.main_currency,
  foot: [] as Row[],
  list: false,
});

/** Takes the year-end entries between two days out of a list of balances (FIN-85). */
async function takeOut(
  { db, request }: Context,
  figures: Map<string, number>,
  p: Period,
  sign: (account: string) => 1 | -1 = () => 1,
): Promise<Map<string, number>> {
  if (!request.withoutYearEnd) return figures;
  const entries = await selectAll((from, to) =>
    db.rpc("year_end_amounts", { p_from: p.from, p_to: p.to }).order("account_id").range(from, to),
  );
  for (const e of entries) {
    const left = (figures.get(e.account_id) ?? 0) - sign(e.account_id) * Number(e.amount);
    if (left === 0) figures.delete(e.account_id);
    else figures.set(e.account_id, left);
  }
  return figures;
}

// Profit and loss --------------------------------------------------------------------------

const profitOf = async (db: FinanceDb, p: Period, basis: Basis) =>
  new Map(
    (
      await selectAll((from, to) =>
        db
          .rpc("profit_and_loss", { p_from: p.from, p_to: p.to, p_basis: basis })
          .order("account_id")
          .range(from, to),
      )
    ).map((r) => [r.account_id, Number(r.amount)]),
  );

async function profit(c: Context): Promise<Sheet> {
  const { db, request, show } = c;
  const beside = new Beside(request, show, W.amount);
  const chart = await loadChart(db);
  const types = new Map(chart.map((a) => [a.id, a.type]));
  // Income is counted as earned, so its entries stand the other way round.
  const read = async (p: Period) => {
    const figures = await takeOut(c, await profitOf(db, p, request.basis), p, (id) =>
      types.get(id) === "income" ? -1 : 1,
    );
    // An entry also moves accounts that are not in this report.
    return new Map([...figures].filter(([id]) => /^(income|cost)$/.test(types.get(id) ?? "")));
  };
  const [[now, before], difference] = await Promise.all([
    twice(request, read),
    request.basis === "paid"
      ? db
          .rpc("basis_difference", { p_from: request.period.from, p_to: request.period.to })
          .single()
          .then(rows)
      : null,
  ]);
  const columns = beside.columns(W.accountName);
  // The two ways to count both have the year-end entries, or both have not.
  const leftOut =
    difference && request.withoutYearEnd
      ? (
          await selectAll((from, to) =>
            db
              .rpc("year_end_amounts", { p_from: request.period.from, p_to: request.period.to })
              .order("account_id")
              .range(from, to),
          )
        ).reduce(
          (sum, e) =>
            /^(income|cost)$/.test(types.get(e.account_id) ?? "") ? sum + Number(e.amount) : sum,
          0,
        )
      : 0;
  const list: Row[] = [];
  let left: [number, number] = [0, 0];
  const part = (name: keyof typeof W.profitParts, type: string, sections: string[]) => {
    const own = chart.filter(
      (a) => a.type === type && sections.includes(a.section) && (now.has(a.id) || before.has(a.id)),
    );
    const sign = type === "income" ? 1 : -1;
    const sums: [number, number] = [sumOf(own, now), sumOf(own, before)];
    left = [left[0] + sign * sums[0], left[1] + sign * sums[1]];
    if (own.length === 0) return false;
    list.push(head(W.profitParts[name], columns));
    for (const a of own)
      list.push(
        beside.row("line", a.name, now.get(a.id) ?? 0, before.get(a.id) ?? 0, (p) =>
          behind(request, a.id, p),
        ),
      );
    list.push(beside.row("sum", W.profitSums[name], ...sums));
    return true;
  };
  part("sales", "income", ["sales"]);
  if (part("goods", "cost", ["goods"])) list.push(beside.row("sum", W.grossProfit, ...left));
  part("otherIncome", "income", ["other"]);
  part("running", "cost", ["running"]);
  part("otherCosts", "cost", ["other"]);
  const beforeTax: [number, number] = [...left];
  if (chart.some((a) => a.section === "profit_tax" && (now.has(a.id) || before.has(a.id)))) {
    list.push(beside.row("sum", W.beforeTax, ...beforeTax));
    part("profitTax", "cost", ["profit_tax"]);
  }
  const names = c.business.kind === "ngo" ? W.ngo : W;
  if (list.length > 0)
    list.push(beside.row("result", left[0] < 0 ? names.theLoss : names.theProfit, ...left));
  return {
    ...base(c, aboutOf(c, true)),
    columns,
    rows: list,
    ...(difference && list.length > 0
      ? {
          extra: {
            title: W.why.title,
            rows: [
              [W.why.billed, Number(difference.billed) + leftOut, true],
              [W.why.invoicesBilled, -Number(difference.invoices_billed)],
              [W.why.invoicesPaid, Number(difference.invoices_paid)],
              [W.why.billsBilled, Number(difference.bills_billed)],
              [W.why.billsPaid, -Number(difference.bills_paid)],
              ...(Number(difference.rates)
                ? [[W.why.rates, -Number(difference.rates)] as [string, number]]
                : []),
              [W.why.paid, Number(difference.paid) + leftOut, true],
            ] as [string, number, boolean?][],
          },
        }
      : {}),
  };
}

// Balance sheet ----------------------------------------------------------------------------

const balancesOn = async (db: FinanceDb, day: string) =>
  new Map(
    (
      await selectAll((from, to) =>
        db.rpc("balances_on", { p_date: day }).order("account_id").range(from, to),
      )
    ).map((r) => [r.account_id, Number(r.balance)]),
  );

/** The balances of a day, with or without the year-end entries of the year it is in. */
const balancesAt = async (c: Context, day: string) =>
  takeOut(c, await balancesOn(c.db, day), {
    from: yearStart(day, c.business.year_first_month),
    to: day,
  });

async function balance(c: Context): Promise<Sheet> {
  const { db, request, show, business } = c;
  const beside = new Beside(request, show, W.amount);
  const [chart, [now, before]] = await Promise.all([
    loadChart(db),
    twice(request, (p) => balancesAt(c, p.to)),
  ]);
  const columns = beside.columns(W.accountName);
  const list: Row[] = [];
  const ngo = business.kind === "ngo";
  const part = (type: string, sections: Section[], sign: 1 | -1) => {
    for (const section of sections) {
      const own = chart.filter(
        (a) => a.type === type && a.section === section && (now.has(a.id) || before.has(a.id)),
      );
      if (own.length === 0) continue;
      if (type !== "equity")
        list.push(
          head(
            section === "other" && type === "liability" ? W.owesOther : W.sections[section],
            columns,
          ),
        );
      for (const a of own)
        list.push(
          beside.row(
            "line",
            a.name,
            sign * (now.get(a.id) ?? 0),
            sign * (before.get(a.id) ?? 0),
            (p) => behind(request, a.id, p),
          ),
        );
      // A part of one line needs no sum.
      if (type !== "equity" && own.length > 1)
        list.push(
          beside.row(
            "sum",
            W.sectionSums[section],
            sign * sumOf(own, now),
            sign * sumOf(own, before),
          ),
        );
    }
    const own = chart.filter((a) => a.type === type);
    return [sign * sumOf(own, now), sign * sumOf(own, before)] as [number, number];
  };
  const add = (a: [number, number], b: [number, number]): [number, number] => [
    a[0] + b[0],
    a[1] + b[1],
  ];
  if (now.size > 0 || before.size > 0) {
    const has = part("asset", ["money", "owed_to_us", "stock", "other", "keep"], 1);
    list.push(beside.row("result", W.hasAll, ...has));
    const owes = part("liability", ["we_owe", "tax", "staff", "loans", "other"], -1);
    list.push(beside.row("result", W.owesAll, ...owes));
    list.push(head(ngo ? W.ngoOwner : W.owner, columns));
    const owner = part("equity", ["owner"], -1);
    // What was earned since the business year began is not booked to the owner before it ends.
    const earning = chart.filter((a) => a.type === "income" || a.type === "cost");
    const year: [number, number] = [-sumOf(earning, now), -sumOf(earning, before)];
    const first = (p: Period) => yearStart(p.to, business.year_first_month);
    list.push(
      beside.row(
        "line",
        W.profitOfYear(show.day(first(request.period))),
        ...year,
        (p) =>
          `/reports/profit?period=own&from=${first(p)}&to=${p.to}&basis=billed${request.withoutYearEnd ? "&yearend=without" : ""}`,
      ),
    );
    const own = add(owner, year);
    list.push(beside.row("sum", ngo ? W.ngoOwnerAll : W.ownerAll, ...own));
    list.push(beside.row("result", W.bothAll, ...add(owes, own)));
  }
  return { ...base(c, aboutOf(c)), columns, rows: list };
}

// Cash flow --------------------------------------------------------------------------------

async function cash(c: Context): Promise<Sheet> {
  const { db, request, show, business } = c;
  const beside = new Beside(request, show, W.amount);
  const read = async (p: Period) => {
    const [flow, chart, balances] = await Promise.all([
      selectAll((from, to) =>
        db
          .rpc("cash_flow", { p_from: p.from, p_to: p.to })
          .order("part")
          .order("account_id")
          .range(from, to),
      ),
      loadChart(db),
      balancesOn(db, new Date(Date.parse(p.from) - 86_400_000).toISOString().slice(0, 10)),
    ]);
    const start = sumOf(
      chart.filter((a) => a.section === "money"),
      balances,
    );
    return {
      chart,
      start,
      parts: new Map(flow.map((f) => [`${f.part} ${f.account_id}`, Number(f.amount)])),
    };
  };
  const [now, before] = await Promise.all([
    read(request.period),
    request.other ? read(request.other) : null,
  ]);
  const columns = beside.columns(W.accountName);
  const of = (part: string) => {
    const own = now.chart.filter(
      (a) => now.parts.has(`${part} ${a.id}`) || before?.parts.has(`${part} ${a.id}`),
    );
    const figure = (a: Account, from: typeof before) => from?.parts.get(`${part} ${a.id}`) ?? 0;
    return {
      own,
      figure,
      sums: [
        own.reduce((s, a) => s + figure(a, now), 0),
        own.reduce((s, a) => s + figure(a, before), 0),
      ] as [number, number],
    };
  };
  const list: Row[] = [];
  const names: Record<string, string> = W.cashNames;
  let end: [number, number] = [now.start, before?.start ?? 0];
  const add = (b: [number, number]) => {
    end = [end[0] + b[0], end[1] + b[1]];
  };
  // Money from before the books is there at the start, and not something that came in.
  const opened = of("start").sums;
  if (!nothing(opened) && nothing(end)) {
    add(opened);
    list.push(beside.row("sum", W.cashBefore, ...end));
  } else {
    list.push(beside.row("sum", W.cashStart, ...end));
    if (!nothing(opened)) {
      add(opened);
      list.push(beside.row("line", W.cashBefore, ...opened));
    }
  }
  for (const part of ["daily", "keep", "finance"] as const) {
    const { own, figure, sums } = of(part);
    if (own.length === 0) continue;
    list.push(head(W.cashParts[part], columns));
    for (const a of own)
      list.push(
        beside.row("line", names[a.key ?? ""] ?? a.name, figure(a, now), figure(a, before), (p) =>
          behind(request, a.id, p, part),
        ),
      );
    list.push(beside.row("sum", W.cashSums[part], ...sums));
    add(sums);
  }
  const rates = of("rates");
  if (rates.own.length > 0) {
    const [exchange] = rates.own;
    list.push(
      beside.row("line", W.cashRates, ...rates.sums, (p) =>
        behind(request, exchange?.id ?? null, p, "rates"),
      ),
    );
    add(rates.sums);
  }
  list.push(beside.row("result", W.cashEnd, ...end));
  return {
    ...base(c, aboutOf(c)),
    columns,
    rows: nothing(end) && list.length === 2 ? [] : list,
    currency: business.main_currency,
  };
}

// Month by month ---------------------------------------------------------------------------

async function months(c: Context): Promise<Sheet> {
  const { db, request, show } = c;
  const { period, basis } = request;
  const lines = await profitBy(db, period, ["month"], basis);
  const all = new Map(monthsBetween(period.from, period.to).map((m) => [m, [0, 0]]));
  for (const l of lines) {
    const sums = all.get(monthOf(l.month ?? ""));
    if (sums)
      sums[l.type === "income" ? 0 : 1] = (sums[l.type === "income" ? 0 : 1] ?? 0) + l.amount;
  }
  const cells = (label: string, [income = 0, costs = 0]: number[]): Value[] => [
    label,
    money(income),
    money(costs),
    money(income - costs),
  ];
  const total = [0, 1].map((i) => [...all.values()].reduce((s, m) => s + (m[i] ?? 0), 0));
  const link = (month: string) => {
    const [y = 0, m = 1] = month.split("-").map(Number);
    const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const from = `${month}-01` < period.from ? period.from : `${month}-01`;
    const query = new URLSearchParams({
      period: "own",
      from,
      to: last > period.to ? period.to : last,
      basis,
    });
    return `/reports/profit?${query.toString()}`;
  };
  return {
    ...base(c, aboutOf(c, true)),
    columns: [
      { label: W.month, kind: "text" },
      { label: W.income, kind: "money" },
      { label: W.costs, kind: "money" },
      { label: W.profit, kind: "money" },
    ],
    rows: [...all].map(([month, sums]) =>
      line(cells(`${show.shortMonth(`${month}-01`)} ${month.slice(0, 4)}`, sums), [link(month)]),
    ),
    foot: [{ look: "result", cells: cells(W.total, total) }],
    // A year is read as one page.
    list: all.size > 12,
  };
}

// Who owes whom ----------------------------------------------------------------------------

type Open = {
  document_id: string | null;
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

async function open(c: Context): Promise<Sheet> {
  const { db, request, business } = c;
  const customers = request.kind === "owed";
  const day = request.period.to;
  const all = (
    (await selectAll((from, to) =>
      db
        .rpc("open_on", { p_date: day, p_side: customers ? "customer" : "supplier" })
        .order("due", { nullsFirst: true })
        .order("document_id")
        .range(from, to),
    )) as Open[]
  ).map((o) => ({ ...o, open_minor: Number(o.open_minor), open_base: Number(o.open_base) }));
  const bucket = (o: Open) => (o.late <= 0 ? 0 : Math.min(4, Math.ceil(o.late / 30)));
  const total = all.reduce((s, o) => s + o.open_base, 0);
  const shared = base(c, aboutOf(c));
  const nameColumn: Column = { label: customers ? W.customer : W.supplier, kind: "text" };

  if (request.by === "document") {
    const wanted = request.contact ? all.filter((o) => o.contact_id === request.contact) : all;
    const name = request.contact ? wanted[0]?.contact : null;
    const worth = wanted.reduce((s, o) => s + o.open_base, 0);
    const path = customers ? "/invoices" : "/bills";
    // What it is worth is only said when something is open in another currency.
    const others = wanted.some((o) => o.currency !== business.main_currency);
    return {
      ...shared,
      ...(name ? { title: `${shared.title}: ${name}` } : {}),
      columns: [
        nameColumn,
        { label: customers ? W.invoice : W.bill, kind: "text" },
        { label: W.due, kind: "day", wide: true },
        { label: W.late, kind: "count" },
        { label: W.open, kind: "money", wide: others },
        ...(others
          ? [{ label: W.worth(business.main_currency), kind: "money" } satisfies Column]
          : []),
      ],
      rows: [...wanted]
        .sort((a, b) => b.late - a.late || (a.due ?? "").localeCompare(b.due ?? ""))
        .map((o) =>
          line(
            [
              o.contact ?? W.noName,
              o.number ?? W.shopCredit,
              o.due ? { day: o.due } : null,
              o.late > 0 ? { count: o.late } : null,
              money(o.open_minor, o.currency),
              ...(others ? [money(o.open_base)] : []),
            ],
            [
              null,
              o.number && o.document_id ? `${path}/${o.document_id}` : null,
              null,
              null,
              ...(others ? [null] : []),
              behind(request, o.document_id, request.period),
            ],
          ),
        ),
      foot: [
        {
          look: "result",
          cells: [W.total, null, null, null, ...(others ? [null] : []), money(worth)],
        },
      ],
      list: true,
    };
  }

  const names = new Map<string, { id: string | null; name: string; parts: number[] }>();
  for (const o of all) {
    const key = o.contact_id ?? o.contact ?? "";
    const one = names.get(key) ?? {
      id: o.contact_id,
      name: o.contact ?? W.noName,
      parts: [0, 0, 0, 0, 0],
    };
    one.parts[bucket(o)] = (one.parts[bucket(o)] ?? 0) + o.open_base;
    names.set(key, one);
  }
  const sum = (parts: number[]) => parts.reduce((s, n) => s + n, 0);
  const totals = W.buckets.map((_b, i) =>
    all.filter((o) => bucket(o) === i).reduce((s, o) => s + o.open_base, 0),
  );
  return {
    ...shared,
    columns: [
      nameColumn,
      ...W.buckets.map((label): Column => ({ label, kind: "money", wide: true })),
      { label: W.total, kind: "money" },
    ],
    rows: [...names.values()]
      .sort((a, b) => sum(b.parts) - sum(a.parts) || a.name.localeCompare(b.name))
      .map((n) => {
        const link = n.id
          ? `/reports/${request.kind}?day=${day}&by=document&contact=${n.id}`
          : null;
        return line(
          [n.name, ...n.parts.map((p) => some(p)), money(sum(n.parts))],
          [link, ...n.parts.map(() => null), null],
        );
      }),
    foot: [{ look: "result", cells: [W.total, ...totals.map((t) => some(t)), money(total)] }],
    list: true,
  };
}

// What was sold ----------------------------------------------------------------------------

async function sales(c: Context): Promise<Sheet> {
  const { db, request } = c;
  const item = request.kind === "products";
  const read = async (p: Period) =>
    new Map(
      (
        await selectAll((from, to) =>
          db
            .rpc("sales_by", {
              p_from: p.from,
              p_to: p.to,
              p_basis: request.basis,
              p_by: item ? "item" : "contact",
            })
            .order("id")
            .range(from, to),
        )
      ).map((r) => {
        const id = r.id as string | null;
        return [
          id ?? "none",
          {
            id,
            name: (r.name as string | null) ?? (item ? W.noProduct : W.noName),
            quantity: r.quantity === null ? null : Number(r.quantity),
            amount: Number(r.amount),
          },
        ];
      }),
    );
  const [now, before] = await Promise.all([
    read(request.period),
    request.other ? read(request.other) : null,
  ]);
  const total = [...now.values()].reduce((s, r) => s + r.amount, 0);
  const totalBefore = [...(before?.values() ?? [])].reduce((s, r) => s + r.amount, 0);
  const share = (n: number): Value => (total > 0 ? { percent: (n / total) * 100 } : null);
  // Quantities belong to invoices, so they are not known for what was paid of them.
  const quantities = item && request.basis === "billed";
  const beside = new Beside(request, c.show, W.amount);
  const [name, ...figures] = beside.columns(item ? W.product : W.customer);
  const all = [...new Map([...(before ?? []), ...now]).entries()].map(([key, r]) => ({
    ...r,
    now: now.get(key)?.amount ?? 0,
    quantity: now.get(key)?.quantity ?? null,
    before: before?.get(key)?.amount ?? 0,
  }));
  return {
    ...base(c, aboutOf(c, true)),
    columns: [
      ...(name ? [name] : []),
      ...(quantities ? [{ label: W.quantity, kind: "count", wide: true } as Column] : []),
      ...figures,
      ...(request.other ? [] : [{ label: W.share, kind: "share", wide: true } as Column]),
    ],
    rows: all
      .sort((a, b) => b.now - a.now || b.before - a.before || a.name.localeCompare(b.name))
      .map((r) =>
        line(
          [
            r.name,
            ...(quantities ? [!r.id || r.quantity === null ? null : { count: r.quantity }] : []),
            ...beside.cells(r.now, r.before),
            ...(request.other ? [] : [share(r.now)]),
          ],
          [
            !item && r.id ? `/counterparties/${r.id}` : null,
            ...(quantities ? [null] : []),
            behind(request, r.id, request.period),
            request.other ? behind(request, r.id, request.other) : null,
          ],
        ),
      ),
    foot: [
      {
        look: "result",
        cells: [
          W.total,
          ...(quantities ? [null] : []),
          ...beside.cells(total, totalBefore),
          ...(request.other ? [] : [share(total)]),
        ],
      },
    ],
    list: true,
  };
}

// Tax --------------------------------------------------------------------------------------

async function tax(c: Context): Promise<Sheet> {
  const { db, request } = c;
  const all = await selectAll((from, to) =>
    db
      .rpc("tax_summary", { p_from: request.period.from, p_to: request.period.to })
      .order("side", { ascending: false })
      .order("percent", { ascending: false, nullsFirst: false })
      .order("tax_rate_id")
      .order("source", { nullsFirst: true })
      .range(from, to),
  );
  const costs = all.some((l) => Number(l.cost) !== 0);
  const columns: Column[] = [
    { label: W.tax, kind: "text" },
    { label: W.rate, kind: "share" },
    { label: W.net, kind: "money", wide: true },
    { label: W.taxAmount, kind: "money" },
    ...(costs ? [{ label: W.taxCost, kind: "money", wide: true } as Column] : []),
  ];
  const list: Row[] = [];
  const sums = { sold: 0, bought: 0 };
  for (const side of ["sold", "bought"] as const) {
    const own = all.filter((l) => l.side === side);
    if (own.length === 0) continue;
    list.push(head(W[side], columns));
    let [net, cost] = [0, 0];
    for (const l of own) {
      net += Number(l.net);
      cost += Number(l.cost);
      sums[side] += Number(l.tax);
      const percent = l.percent as number | null;
      list.push(
        line([
          (l.name as string | null) ?? (l.source ? W.otherTax : W.noTax),
          percent === null ? null : { percent: Number(percent) },
          some(Number(l.net)),
          money(Number(l.tax)),
          ...(costs ? [some(Number(l.cost))] : []),
        ]),
      );
    }
    list.push({
      look: "sum",
      cells: [
        side === "sold" ? W.soldAll : W.boughtAll,
        null,
        money(net),
        money(sums[side]),
        ...(costs ? [some(cost)] : []),
      ],
    });
  }
  const left = sums.sold - sums.bought;
  if (list.length > 0)
    list.push({
      look: "result",
      cells: [
        left < 0 ? W.taxBack : W.taxLeft,
        null,
        null,
        money(Math.abs(left)),
        ...(costs ? [null] : []),
      ],
    });
  return { ...base(c, aboutOf(c)), columns, rows: list, note: W.taxNote };
}

// Payroll ----------------------------------------------------------------------------------

/** Approved and paid payrolls, each currency by itself. */
async function payroll(c: Context): Promise<Sheet> {
  const { db, request, show } = c;
  const { period } = request;
  const runs = await selectAll((from, to) =>
    db
      .from("payroll_runs")
      .select(
        "id, period_month, status, payslips(currency, gross_minor, total_deductions_minor, net_minor)",
      )
      .gte("period_month", `${period.from.slice(0, 7)}-01`)
      .lte("period_month", period.to)
      .neq("status", "draft")
      .order("period_month")
      .order("id")
      .range(from, to),
  );
  type Sums = { people: number; gross: number; deductions: number; net: number };
  const add = (into: Map<string, Sums>, currency: string, s: Sums) => {
    const t = into.get(currency) ?? { people: 0, gross: 0, deductions: 0, net: 0 };
    into.set(currency, {
      people: t.people + s.people,
      gross: t.gross + s.gross,
      deductions: t.deductions + s.deductions,
      net: t.net + s.net,
    });
  };
  const cells = (currency: string, s: Sums): Value[] => [
    money(s.gross, currency),
    money(s.deductions, currency),
    money(s.net, currency),
  ];
  const totals = new Map<string, Sums>();
  const list: Row[] = [];
  for (const run of runs) {
    const by = new Map<string, Sums>();
    for (const p of run.payslips)
      add(by, p.currency, {
        people: 1,
        gross: Number(p.gross_minor),
        deductions: Number(p.total_deductions_minor),
        net: Number(p.net_minor),
      });
    for (const [currency, s] of [...by].sort()) {
      add(totals, currency, s);
      list.push(
        line(
          [
            show.month(run.period_month),
            run.status === "paid" ? W.payrollStates.paid : W.payrollStates.approved,
            { count: s.people },
            ...cells(currency, s),
          ],
          [`/payroll/runs/${run.id}`],
        ),
      );
    }
  }
  return {
    ...base(c, {
      when: W.between(show.day(period.from), show.day(period.to)),
      how: W.ownCurrencies,
    }),
    columns: [
      { label: W.month, kind: "text" },
      { label: W.status, kind: "text", wide: true },
      { label: W.payslips, kind: "count", wide: true },
      { label: W.gross, kind: "money", wide: true },
      { label: W.deductions, kind: "money", wide: true },
      { label: W.netPay, kind: "money" },
    ],
    rows: list,
    foot: [...totals].sort().map(([currency, s]) => ({
      look: "result" as const,
      cells: [W.payrollTotal(currency), null, null, ...cells(currency, s)],
    })),
    list: true,
  };
}

// For the accountant -----------------------------------------------------------------------

async function trial(c: Context): Promise<Sheet> {
  const { db, request } = c;
  const day = request.period.to;
  const [chart, balances] = await Promise.all([loadChart(db), balancesAt(c, day)]);
  const own = chart.filter((a) => balances.has(a.id));
  const side = (minor: number): Value[] =>
    minor > 0 ? [money(minor), null] : [null, money(-minor)];
  const first = yearStart(day, c.business.year_first_month);
  const sum = (sign: 1 | -1) =>
    own.reduce((s, a) => s + Math.max(0, sign * (balances.get(a.id) ?? 0)), 0);
  return {
    ...base(c, aboutOf(c)),
    columns: [
      { label: W.code, kind: "text", wide: true },
      { label: W.accountName, kind: "text" },
      { label: W.debit, kind: "money" },
      { label: W.credit, kind: "money" },
    ],
    rows: own.map((a) => {
      const link = `/reports/ledger?period=own&from=${first}&to=${day}&account=${a.id}`;
      return line([a.code, a.name, ...side(balances.get(a.id) ?? 0)], [null, link]);
    }),
    foot: [{ look: "result", cells: [null, W.total, money(sum(1)), money(sum(-1))] }],
    list: true,
  };
}

async function ledger(c: Context): Promise<Sheet> {
  const { db, request } = c;
  const { period } = request;
  const chart = await loadChart(db);
  const account = chart.find((a) => a.id === request.account);
  if (account) {
    const lines = await selectAll((from, to) =>
      db
        .rpc("ledger_lines", {
          p_account_id: account.id,
          p_from: period.from,
          p_to: period.to,
        })
        .order("line")
        .range(from, to),
    );
    const last = Number(lines.at(-1)?.balance ?? 0);
    const sum = (key: "debit" | "credit") => lines.reduce((s, l) => s + Number(l[key]), 0);
    return {
      ...base(c, aboutOf(c)),
      slug: fileName(`ledger ${account.code} ${account.name}`),
      title: W.ledgerOf(account.code, account.name),
      columns: [
        { label: W.date, kind: "day" },
        { label: W.what, kind: "text" },
        { label: W.who, kind: "text", wide: true },
        { label: W.debit, kind: "money" },
        { label: W.credit, kind: "money" },
        { label: W.balance, kind: "money", wide: true },
      ],
      rows: lines.map((l): Row => {
        if (l.line === 0)
          return {
            look: "sum",
            cells: [
              { day: period.from },
              W.startBalance,
              null,
              null,
              null,
              money(Number(l.balance)),
            ],
          };
        const memo = l.memo as string | null;
        const kinds: Record<string, string> = words.books.kinds;
        return line(
          [
            { day: l.entry_date },
            l.source_kind === "new_year"
              ? W.newYear
              : (memo ?? kinds[l.source_kind] ?? words.books.kinds.other),
            (l.contact as string | null) ?? null,
            some(Number(l.debit)),
            some(Number(l.credit)),
            money(Number(l.balance)),
          ],
          [null, l.entry_id ? `/journal/${l.entry_id}` : null],
        );
      }),
      foot: [
        {
          look: "result",
          cells: [
            { day: period.to },
            W.endBalance,
            null,
            some(sum("debit")),
            some(sum("credit")),
            money(last),
          ],
        },
      ],
      list: true,
    };
  }
  const all = new Map(
    (
      await selectAll((from, to) =>
        db
          .rpc("ledger_accounts", { p_from: period.from, p_to: period.to })
          .order("account_id")
          .range(from, to),
      )
    ).map((r) => [r.account_id, r]),
  );
  const used = chart.filter((a) => all.has(a.id));
  const total = (key: "debit" | "credit") =>
    used.reduce((s, a) => s + Number(all.get(a.id)?.[key]), 0);
  return {
    ...base(c, aboutOf(c)),
    columns: [
      { label: W.code, kind: "text", wide: true },
      { label: W.accountName, kind: "text" },
      { label: W.before, kind: "money", wide: true },
      { label: W.debit, kind: "money", wide: true },
      { label: W.credit, kind: "money", wide: true },
      { label: W.after, kind: "money" },
    ],
    rows: used.map((a) => {
      const r = all.get(a.id);
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries({ ...choicesOf(request), account: a.id }))
        if (value) query.set(key, value);
      return line(
        [
          a.code,
          a.name,
          some(Number(r?.before)),
          some(Number(r?.debit)),
          some(Number(r?.credit)),
          money(Number(r?.after)),
        ],
        [null, `/reports/ledger?${query.toString()}`],
      );
    }),
    foot: [
      {
        look: "result",
        cells: [null, W.total, null, money(total("debit")), money(total("credit")), null],
      },
    ],
    list: true,
  };
}

/** One cash box, bank or mobile money, in its own currency, with a running balance (FIN-84). */
export async function accountStatement(
  db: FinanceDb,
  id: string,
  period: Period,
  show: Show,
): Promise<Sheet | null> {
  const account = (await loadAccounts(db)).find((a) => a.id === id);
  if (!account) return null;
  const lines = await selectAll((from, to) =>
    db
      .rpc("account_statement", { p_account_id: id, p_from: period.from, p_to: period.to })
      .order("line")
      .range(from, to),
  );
  const { currency } = account;
  const sum = (key: "money_in" | "money_out") =>
    lines.slice(1).reduce((s, l) => s + Number(l[key]), 0);
  return {
    slug: fileName(`statement ${account.name}`),
    title: W.accountOf(account.name),
    when: W.between(show.day(period.from), show.day(period.to)),
    how: W.inCurrency(currency),
    currency,
    columns: [
      { label: W.date, kind: "day" },
      { label: W.what, kind: "text" },
      { label: W.moneyIn, kind: "money", wide: true },
      { label: W.moneyOut, kind: "money", wide: true },
      { label: W.balance, kind: "money" },
    ],
    oneOnPhone: [2, 3],
    rows: lines.map((l, i): Row => {
      if (i === 0)
        return {
          look: "sum",
          cells: [{ day: period.from }, W.startBalance, null, null, money(Number(l.balance))],
        };
      // What somebody wrote says more than the accounts on the other side.
      const other = [l.memo ?? l.other_side, l.contact].filter(Boolean).join(", ");
      const what =
        l.source_kind === "money_account"
          ? W.startingBalance
          : l.kind === "correction"
            ? W.takenBack(other)
            : other;
      return line(
        [
          { day: l.entry_date },
          what,
          some(Number(l.money_in)),
          some(Number(l.money_out)),
          money(Number(l.balance)),
        ],
        [null, l.entry_id ? `/journal/${l.entry_id}` : null],
      );
    }),
    foot: [
      {
        look: "result",
        cells: [
          { day: period.to },
          W.endBalance,
          some(sum("money_in")),
          some(sum("money_out")),
          money(Number(lines.at(-1)?.balance ?? 0)),
        ],
      },
    ],
    list: true,
  };
}

/** The report somebody asked for, or null when an account still has to be chosen. */
export async function buildSheet(c: Context): Promise<Sheet | null> {
  const { request, db, show } = c;
  switch (request.kind) {
    case "profit":
      return profit(c);
    case "balance":
      return balance(c);
    case "cash":
      return cash(c);
    case "months":
      return months(c);
    case "owed":
    case "owing":
      return open(c);
    case "customers":
    case "products":
      return sales(c);
    case "tax":
      return tax(c);
    case "payroll":
      return payroll(c);
    case "trial":
      return trial(c);
    case "ledger":
      return ledger(c);
    case "account":
      return request.account ? accountStatement(db, request.account, request.period, show) : null;
  }
}
