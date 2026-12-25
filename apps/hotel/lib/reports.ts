// Reports (docs/hotel-plan.md, H12). Each builds one table that the screen, the PDF and the
// Excel file all show, so the numbers always agree. The sums come from the database.
import { formatPhone } from "@corex/core/phone";
import { periodFrom } from "@corex/product/period";
import { rows, selectAll } from "@corex/product/queries";
import type { Cell, MoneyCell, Period, ReportTable } from "@corex/product/report-table";
import { STATE_LABEL } from "./bookings";
import { EXPENSES, expenseName } from "./cash";
import { monthEnd } from "./companies";
import { addDays, fullDay, isDay, nightsBetween, rangeWords, shortDay } from "./days";
import { EVENT_LABEL, type EventState, localTime } from "./events";
import type { FeatureId } from "./features";
import { METHODS, methodName } from "./money";
import type { HotelDb } from "./supabase";

type Def = {
  label: string;
  /** False: how it is now, whatever the dates. */
  dates: boolean;
  parts?: Record<string, string>;
  feature?: FeatureId;
};
export const REPORTS = {
  rooms: {
    label: "Rooms",
    dates: true,
    parts: { types: "By room type", nights: "Night by night" },
  },
  money: {
    label: "Money received",
    dates: true,
    parts: {
      days: "Day by day",
      methods: "By way of paying",
      sold: "What was sold",
      food: "Food and drinks",
      off: "Taken off",
    },
  },
  unpaid: { label: "Unpaid bills", dates: false },
  expenses: {
    label: "Expenses",
    dates: true,
    parts: { kinds: "By kind", list: "One by one" },
  },
  closed: { label: "Closed days", dates: true },
  companies: { label: "Companies", dates: true, feature: "companies" },
  halls: { label: "Halls and events", dates: true, feature: "halls" },
} as const satisfies Record<string, Def>;
export type ReportKind = keyof typeof REPORTS;
const def = (kind: ReportKind): Def => REPORTS[kind];

export const reportsFor = (on: ReadonlySet<FeatureId>) =>
  (Object.keys(REPORTS) as ReportKind[]).filter((k) => {
    const { feature } = def(k);
    return !feature || on.has(feature);
  });

/** The tables of one report; food only for a hotel with a restaurant. */
export const partsOf = (kind: ReportKind, on: ReadonlySet<FeatureId>): [string, string][] =>
  Object.entries(def(kind).parts ?? {}).filter(([p]) => p !== "food" || on.has("restaurant"));

export type ReportParams = { report?: string; part?: string; from?: string; to?: string };
export type ReportRequest = { kind: ReportKind; part: string; period: Period };

/** One year at most, so that every night can be counted by itself. */
export const LONGEST_DAYS = 366;

/** What was asked for, or the first report. */
export function readReportRequest(
  params: ReportParams,
  on: ReadonlySet<FeatureId>,
  today: string,
): ReportRequest {
  const kind = reportsFor(on).find((k) => k === params.report) ?? "rooms";
  const parts = partsOf(kind, on).map(([p]) => p);
  const asked = periodFrom(
    {
      ...(isDay(params.from) ? { from: params.from } : {}),
      ...(isDay(params.to) ? { to: params.to } : {}),
    },
    {
      from: `${today.slice(0, 7)}-01`,
      to: kind === "halls" ? monthEnd(`${today.slice(0, 7)}-01`) : today,
    },
  );
  // Only events are known before their day.
  const last = kind === "halls" ? addDays(today, LONGEST_DAYS) : today;
  const to = asked.to > last ? last : asked.to;
  const earliest = addDays(to, 1 - LONGEST_DAYS);
  const from = asked.from > to ? to : asked.from < earliest ? earliest : asked.from;
  return {
    kind,
    part: parts.find((p) => p === params.part) ?? parts[0] ?? "",
    period: { from, to },
  };
}

export function reportQuery({ kind, part, period }: ReportRequest): string {
  return new URLSearchParams({
    report: kind,
    ...(part ? { part } : {}),
    ...(def(kind).dates ? { from: period.from, to: period.to } : {}),
  }).toString();
}

export const periodWords = ({ from, to }: Period) =>
  from === to ? fullDay(from) : rangeWords(from, to);

export type ReportContext = {
  db: HotelDb;
  today: string;
  timezone: string;
  base: string;
  nameOf: (id: string | null) => string;
};

// Small sums ------------------------------------------------------------------------------------

const cash = (minor: number, currency: string): MoneyCell => ({ minor, currency });
const sum = <T>(list: readonly T[], of: (row: T) => number) =>
  list.reduce((t, row) => t + of(row), 0);

/** One line under the table for each currency: they are never added together. */
function totalsBy<T extends { currency: string | null }>(
  list: readonly T[],
  line: (mine: T[], currency: string) => Cell[],
): Cell[][] {
  const currencies = [...new Set(list.map((r) => r.currency ?? "USD"))].sort().reverse();
  return currencies.map((c) => {
    const [first, ...rest] = line(
      list.filter((r) => (r.currency ?? "USD") === c),
      c,
    );
    const name =
      currencies.length > 1 ? `Together, ${c === "USD" ? "US" : "Liberian"} dollars` : first;
    return [name ?? "", ...rest];
  });
}

const part = (of: number, all: number) => (all > 0 ? `${Math.round((of / all) * 100)}%` : "-");
const each = (minor: number, count: number, currency: string): Cell =>
  count > 0 ? cash(Math.round(minor / count), currency) : "-";

// Rooms -----------------------------------------------------------------------------------------

export type Night = {
  night: string;
  type_id: string;
  sold: number;
  could: number;
  repair: number;
  amount_minor: number;
};
export type RoomSums = { sold: number; could: number; repair: number; minor: number };

export const roomSums = (list: readonly Night[]): RoomSums => ({
  sold: sum(list, (n) => n.sold),
  could: sum(list, (n) => n.could),
  repair: sum(list, (n) => n.repair),
  minor: sum(list, (n) => n.amount_minor),
});

export const readNights = ({ db }: Pick<ReportContext, "db">, { from, to }: Period) =>
  selectAll((a, b) =>
    db.rpc("night_report", { p_from: from, p_to: to }).order("night").order("type_id").range(a, b),
  );

/** Nights, how full, the average price and the money: the four figures every hotel compares. */
const roomCells = (s: RoomSums, base: string): Cell[] => [
  s.sold,
  s.could,
  s.could === 0 && s.repair > 0 ? "Under repair" : part(s.sold, s.could),
  each(s.minor, s.sold, base),
  cash(s.minor, base),
];

/** The tiles above the rooms report. */
export function roomFigures(list: readonly Night[]) {
  const s = roomSums(list);
  return {
    ...s,
    taken: part(s.sold, s.could),
    average: s.sold > 0 ? Math.round(s.minor / s.sold) : null,
    perRoom: s.could > 0 ? Math.round(s.minor / s.could) : null,
  };
}

/** A column for each night, or for each month when there are more than fit. */
export function roomBars(list: readonly Night[], period: Period) {
  const byMonth = nightsBetween(period.from, period.to) >= 31;
  const groups = new Map<string, Night[]>();
  for (const n of list) {
    const key = byMonth ? n.night.slice(0, 7) : n.night;
    groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  const bars = [...groups].map(([key, mine]) => ({ key, ...roomSums(mine) }));
  return { byMonth, bars, most: Math.max(0, ...bars.map((b) => b.could)) };
}

async function roomsReport(
  { part: shown, period }: ReportRequest,
  context: ReportContext,
): Promise<ReportTable> {
  const { db, base } = context;
  const [list, types] = await Promise.all([
    readNights(context, period),
    db.from("room_types").select("id, name").order("price_minor").order("id").then(rows),
  ]);
  const byNight = shown === "nights";
  const nights = [...new Set(list.map((n) => n.night))];
  const groups: [string, Night[]][] = byNight
    ? nights.map((d) => [shortDay(d), list.filter((n) => n.night === d)])
    : types.map((t) => [t.name, list.filter((n) => n.type_id === t.id)]);
  const lines = groups.filter(([, mine]) => mine.length > 0);
  return {
    slug: byNight ? "rooms-by-night" : "rooms-by-type",
    title: byNight ? "Night by night" : "By room type",
    subtitle: periodWords(period),
    columns: [
      { label: byNight ? "Night" : "Room type" },
      { label: "Nights sold", numeric: true },
      { label: "Could be sold", numeric: true },
      { label: "Rooms taken", numeric: true },
      { label: "Average price", numeric: true },
      { label: "Money for rooms", numeric: true },
    ],
    rows: lines.map(([name, mine]) => [name, ...roomCells(roomSums(mine), base)]),
    ...(lines.length > 0 ? { total: ["Together", ...roomCells(roomSums(list), base)] } : {}),
  };
}

// Money -----------------------------------------------------------------------------------------

export const LINE_KINDS: Record<string, string> = {
  night: "Nights",
  day_use: "Rooms for the day",
  late: "Leaving late",
  kept: "Kept from bookings cancelled late",
  extra: "Extras",
  food: "Food and drinks on a room or a company",
  hall: "Halls",
  package: "Packages for events",
  discount: "Discounts",
};
const KIND_ORDER = Object.keys(LINE_KINDS);

async function takingsReport(
  { part: shown, period }: ReportRequest,
  { db }: ReportContext,
): Promise<ReportTable> {
  const list = (
    await selectAll((a, b) =>
      db
        .rpc("takings", { p_from: period.from, p_to: period.to })
        .order("day")
        .order("part")
        .order("method")
        .order("currency")
        .range(a, b),
    )
  ).filter((t) => t.part !== "expense");
  const byDay = shown === "days";
  const groups: [string, typeof list][] = byDay
    ? [...new Set(list.map((t) => t.day))].map((d) => [
        shortDay(d),
        list.filter((t) => t.day === d),
      ])
    : Object.keys(METHODS).map((m) => [methodName(m), list.filter((t) => t.method === m)]);
  const cells = (mine: typeof list): Cell[] =>
    (["USD", "LRD"] as const).flatMap((c) =>
      ["received", "refund"].map((p) =>
        cash(
          sum(
            mine.filter((t) => t.currency === c && t.part === p),
            (t) => t.amount_minor,
          ),
          c,
        ),
      ),
    );
  return {
    slug: byDay ? "money-received" : "money-by-way-of-paying",
    title: byDay ? "Money received" : "Money received, by way of paying",
    subtitle: periodWords(period),
    columns: [
      { label: byDay ? "Day" : "How" },
      { label: "US dollars", numeric: true },
      { label: "Given back, US$", numeric: true },
      { label: "Liberian dollars", numeric: true },
      { label: "Given back, L$", numeric: true },
    ],
    rows: groups.filter(([, m]) => !byDay || m.length > 0).map(([name, m]) => [name, ...cells(m)]),
    ...(list.length > 0 ? { total: ["Together", ...cells(list)] } : {}),
  };
}

async function soldReport({ period }: ReportRequest, { db }: ReportContext): Promise<ReportTable> {
  const list = rows(await db.rpc("sold_report", { p_from: period.from, p_to: period.to })).sort(
    (a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
  );
  const line = (mine: typeof list, c: string): Cell[] => [
    cash(
      sum(mine, (l) => l.amount_minor),
      c,
    ),
    cash(
      sum(mine, (l) => l.tax_minor),
      c,
    ),
  ];
  return {
    slug: "what-was-sold",
    title: "What was sold",
    subtitle: `${periodWords(period)}, paid or not`,
    columns: [
      { label: "What" },
      { label: "How many", numeric: true },
      { label: "Amount", numeric: true },
      { label: "Tax in it", numeric: true },
    ],
    rows: list.map((l) => [LINE_KINDS[l.kind] ?? l.kind, l.count, ...line([l], l.currency)]),
    totals: totalsBy(list, (mine, c) => ["Together", "", ...line(mine, c)]),
  };
}

async function foodReport(
  { period }: ReportRequest,
  { db, base }: ReportContext,
): Promise<ReportTable> {
  const list = await selectAll((a, b) =>
    db
      .rpc("food_report", { p_from: period.from, p_to: period.to })
      .order("amount_minor", { ascending: false })
      .order("part")
      .order("name")
      .range(a, b),
  );
  return {
    slug: "food-and-drinks",
    title: "Food and drinks",
    subtitle: periodWords(period),
    columns: [
      { label: "What" },
      { label: "Part of the menu" },
      { label: "How many", numeric: true },
      { label: "Amount", numeric: true },
    ],
    rows: list.map((l) => [l.name, l.part, l.count, cash(l.amount_minor, base)]),
    ...(list.length > 0
      ? {
          total: [
            "Together",
            "",
            sum(list, (l) => l.count),
            cash(
              sum(list, (l) => l.amount_minor),
              base,
            ),
          ],
        }
      : {}),
  };
}

const OFF: Record<string, string> = {
  discount: "Discount",
  taken_back: "Off the bill",
  order: "Off the order",
};

async function takenOffReport(
  { period }: ReportRequest,
  { db, nameOf }: ReportContext,
): Promise<ReportTable> {
  const list = await selectAll((a, b) =>
    db
      .rpc("taken_off_report", { p_from: period.from, p_to: period.to })
      .order("day", { ascending: false })
      .order("id")
      .range(a, b),
  );
  return {
    slug: "taken-off",
    title: "Discounts and what was taken off",
    subtitle: periodWords(period),
    columns: [
      { label: "Day" },
      { label: "What" },
      { label: "Bill" },
      { label: "Why" },
      { label: "Who" },
      { label: "Amount", numeric: true },
    ],
    rows: list.map((l) => [
      shortDay(l.day),
      [OFF[l.kind] ?? l.kind, l.what].filter(Boolean).join(": "),
      [l.number, l.about].filter(Boolean).join(", "),
      l.reason,
      [
        l.asked_by ? nameOf(l.asked_by) : "The system",
        l.decided_by ? `allowed by ${nameOf(l.decided_by)}` : "",
      ]
        .filter(Boolean)
        .join(", "),
      cash(l.amount_minor, l.currency),
    ]),
    totals: totalsBy(list, (mine, c) => [
      "Together",
      "",
      "",
      "",
      "",
      cash(
        sum(mine, (l) => l.amount_minor),
        c,
      ),
    ]),
  };
}

// Bills that wait for money ---------------------------------------------------------------------

async function unpaidReport({ db, today }: ReportContext): Promise<ReportTable> {
  const list = (
    await selectAll((a, b) =>
      db
        .from("bill_list")
        .select("*")
        .gt("balance_minor", 0)
        .order("balance_minor", { ascending: false })
        .order("id")
        .range(a, b),
    )
  )
    // The bill of an event is written when it is booked, long before anybody has to pay.
    .filter((b) => b.kind !== "event" || b.status !== "booked");
  type Bill = (typeof list)[number];
  const about = (b: Bill) =>
    b.kind === "stay"
      ? `Room ${b.room_numbers ?? "-"}, until ${shortDay(b.until_date ?? today)}`
      : (b.detail ?? "");
  const state = (b: Bill) => {
    if (b.kind === "company")
      return b.sent_at
        ? b.due && b.due < today
          ? `Late since ${shortDay(b.due)}`
          : `Due ${shortDay(b.due ?? today)}`
        : "Not sent yet";
    if (b.status === "in") return "Here now";
    if (b.status === "other") return "Open";
    return b.kind === "event"
      ? "Is over"
      : (STATE_LABEL[b.status as keyof typeof STATE_LABEL] ?? "Left");
  };
  return {
    slug: "unpaid-bills",
    title: "Unpaid bills",
    subtitle: `On ${fullDay(today)}`,
    columns: [
      { label: "Guest or company" },
      { label: "Bill" },
      { label: "About" },
      { label: "State" },
      { label: "Phone" },
      { label: "Still being checked", numeric: true },
      { label: "Left to pay", numeric: true },
    ],
    rows: list.map((b) => [
      b.guest_name ?? "",
      b.number ?? "",
      about(b),
      state(b),
      b.guest_phone ? formatPhone(b.guest_phone) : "",
      (b.to_check_minor ?? 0) > 0 ? cash(b.to_check_minor ?? 0, b.currency ?? "USD") : "",
      cash(b.balance_minor ?? 0, b.currency ?? "USD"),
    ]),
    totals: totalsBy(list, (mine, c) => [
      "Together",
      "",
      "",
      "",
      "",
      "",
      cash(
        sum(mine, (b) => b.balance_minor ?? 0),
        c,
      ),
    ]),
  };
}

// Expenses --------------------------------------------------------------------------------------

async function expensesReport(
  { part: shown, period }: ReportRequest,
  { db, nameOf }: ReportContext,
): Promise<ReportTable> {
  const list = await selectAll((a, b) =>
    db
      .from("expenses")
      .select("*")
      .eq("state", "paid")
      .gte("day", period.from)
      .lte("day", period.to)
      .order("day")
      .order("id")
      .range(a, b),
  );
  const both = (mine: typeof list): Cell[] =>
    (["USD", "LRD"] as const).map((c) =>
      cash(
        sum(
          mine.filter((e) => e.currency === c),
          (e) => e.amount_minor,
        ),
        c,
      ),
    );
  if (shown === "kinds")
    return {
      slug: "expenses-by-kind",
      title: "Expenses by kind",
      subtitle: periodWords(period),
      columns: [
        { label: "Kind" },
        { label: "How many", numeric: true },
        { label: "US dollars", numeric: true },
        { label: "Liberian dollars", numeric: true },
      ],
      rows: Object.keys(EXPENSES).flatMap((k) => {
        const mine = list.filter((e) => e.kind === k);
        // Taken back is no expense: the two lines are one that did not happen.
        const count = sum(mine, (e) => (e.reverses_id ? -1 : 1));
        return mine.length > 0 ? [[expenseName(k), count, ...both(mine)]] : [];
      }),
      ...(list.length > 0
        ? {
            total: ["Together", sum(list, (e) => (e.reverses_id ? -1 : 1)), ...both(list)],
          }
        : {}),
    };
  return {
    slug: "expenses",
    title: "Expenses one by one",
    subtitle: periodWords(period),
    columns: [
      { label: "Day" },
      { label: "What for" },
      { label: "Kind" },
      { label: "Paid by" },
      { label: "Asked by" },
      { label: "Approved by" },
      { label: "Amount", numeric: true },
    ],
    rows: list.map((e) => [
      shortDay(e.day ?? e.asked_day),
      [e.reverses_id ? `Taken back: ${e.what}` : e.what, e.detail].filter(Boolean).join(". "),
      expenseName(e.kind),
      methodName(e.method),
      nameOf(e.asked_by),
      e.decided_by ? nameOf(e.decided_by) : "",
      cash(e.amount_minor, e.currency),
    ]),
    totals: totalsBy(list, (mine, c) => [
      "Together",
      "",
      "",
      "",
      "",
      "",
      cash(
        sum(mine, (e) => e.amount_minor),
        c,
      ),
    ]),
  };
}

// Closed days -----------------------------------------------------------------------------------

export const readClosedDays = ({ db }: Pick<ReportContext, "db">, { from, to }: Period) =>
  selectAll((a, b) =>
    db
      .from("closed_days")
      .select(
        "day, from_day, note, unsent_note, closed_by, cash_counts (usd_minor, lrd_minor, usd_expected, lrd_expected, counted_by, note)",
      )
      .gte("day", from)
      .lte("day", to)
      .order("day")
      .range(a, b),
  );
export type ClosedDay = Awaited<ReturnType<typeof readClosedDays>>[number];

/** Counted minus what should be there, in both currencies. */
export const gapOf = (d: ClosedDay) => ({
  usd: d.cash_counts.usd_minor - d.cash_counts.usd_expected,
  lrd: d.cash_counts.lrd_minor - d.cash_counts.lrd_expected,
});
export const whyOf = (d: ClosedDay) =>
  [d.cash_counts.note, d.note, d.unsent_note].filter(Boolean).join(". ");

async function closedReport(
  { period }: ReportRequest,
  context: ReportContext,
): Promise<ReportTable> {
  const list = await readClosedDays(context, period);
  const { nameOf } = context;
  return {
    slug: "closed-days",
    title: "Closed days",
    subtitle: periodWords(period),
    columns: [
      { label: "Day" },
      { label: "US dollars counted", numeric: true },
      { label: "Difference, US$", numeric: true },
      { label: "Liberian dollars counted", numeric: true },
      { label: "Difference, L$", numeric: true },
      { label: "Counted by" },
      { label: "Closed by" },
      { label: "Why" },
    ],
    rows: list.map((d) => [
      d.from_day === d.day ? shortDay(d.day) : `${shortDay(d.from_day)} to ${shortDay(d.day)}`,
      cash(d.cash_counts.usd_minor, "USD"),
      cash(gapOf(d).usd, "USD"),
      cash(d.cash_counts.lrd_minor, "LRD"),
      cash(gapOf(d).lrd, "LRD"),
      nameOf(d.cash_counts.counted_by),
      nameOf(d.closed_by),
      whyOf(d),
    ]),
    ...(list.length > 0
      ? {
          total: [
            "Differences together",
            "",
            cash(
              sum(list, (d) => gapOf(d).usd),
              "USD",
            ),
            "",
            cash(
              sum(list, (d) => gapOf(d).lrd),
              "LRD",
            ),
            "",
            "",
            "",
          ],
        }
      : {}),
  };
}

// Companies and events --------------------------------------------------------------------------

async function companiesReport(
  { period }: ReportRequest,
  { db }: ReportContext,
): Promise<ReportTable> {
  const list = rows(await db.rpc("company_report", { p_from: period.from, p_to: period.to }));
  const cells = (mine: typeof list, c: string): Cell[] => [
    sum(mine, (l) => l.nights),
    ...(["bought_minor", "paid_minor", "open_minor"] as const).map((key) =>
      cash(
        sum(mine, (l) => l[key]),
        c,
      ),
    ),
  ];
  return {
    slug: "companies",
    title: "Companies",
    subtitle: `${periodWords(period)}. What is left to pay is as of now`,
    columns: [
      { label: "Company" },
      { label: "Nights", numeric: true },
      { label: "Bought", numeric: true },
      { label: "Paid", numeric: true },
      { label: "Left to pay", numeric: true },
    ],
    rows: list.map((l) => [l.name, ...cells([l], l.currency)]),
    totals: totalsBy(list, (mine, c) => ["Together", ...cells(mine, c)]),
  };
}

async function hallsReport(
  { period }: ReportRequest,
  { db, timezone }: ReportContext,
): Promise<ReportTable> {
  // A day wider on both sides, because the hotel's days are not those of the clock in London.
  const list = (
    await selectAll((a, b) =>
      db
        .from("event_list")
        .select("*")
        .gte("starts_at", `${addDays(period.from, -1)}T00:00:00Z`)
        .lt("starts_at", `${addDays(period.to, 2)}T00:00:00Z`)
        .order("starts_at")
        .order("id")
        .range(a, b),
    )
  )
    .map((e) => ({ ...e, day: localTime(e.starts_at ?? "", timezone).day }))
    .filter(
      (e) =>
        e.day >= period.from &&
        e.day <= period.to &&
        (e.state !== "cancelled" || e.total_minor || e.paid_minor),
    );
  const cells = (mine: typeof list, c: string): Cell[] =>
    (["total_minor", "paid_minor"] as const).map((key) =>
      cash(
        sum(mine, (e) => e[key] ?? 0),
        c,
      ),
    );
  return {
    slug: "halls-and-events",
    title: "Halls and events",
    subtitle: periodWords(period),
    columns: [
      { label: "Event" },
      { label: "Day" },
      { label: "Hall" },
      { label: "For" },
      { label: "State" },
      { label: "Guests", numeric: true },
      { label: "Price", numeric: true },
      { label: "Paid", numeric: true },
    ],
    rows: list.map((e) => [
      e.name ?? "",
      shortDay(e.day),
      e.hall_name ?? "",
      e.company_name ?? e.contact ?? "",
      EVENT_LABEL[e.state as EventState],
      e.people ?? 0,
      ...cells([e], e.currency ?? "USD"),
    ]),
    totals: totalsBy(list, (mine, c) => [
      "Together",
      "",
      "",
      "",
      "",
      sum(mine, (e) => e.people ?? 0),
      ...cells(mine, c),
    ]),
  };
}

export function buildReport(request: ReportRequest, context: ReportContext): Promise<ReportTable> {
  switch (request.kind) {
    case "rooms":
      return roomsReport(request, context);
    case "money":
      return request.part === "sold"
        ? soldReport(request, context)
        : request.part === "food"
          ? foodReport(request, context)
          : request.part === "off"
            ? takenOffReport(request, context)
            : takingsReport(request, context);
    case "unpaid":
      return unpaidReport(context);
    case "expenses":
      return expensesReport(request, context);
    case "closed":
      return closedReport(request, context);
    case "companies":
      return companiesReport(request, context);
    case "halls":
      return hallsReport(request, context);
  }
}
