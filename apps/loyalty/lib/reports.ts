// Reports for the owner and managers. Each builds one table that the screen, the PDF and
// the Excel export all show, so the numbers always agree.
import type { Currency } from "@corex/core/money";
import { formatPhone } from "@corex/core/phone";
import { date } from "@corex/product/format";
import { monthToDate, periodFrom } from "@corex/product/period";
import { selectAll } from "@corex/product/queries";
import type { Cell, MoneyCell, Period, ReportTable } from "@corex/product/report-table";
import type { Words } from "./business";
import { type Gift, giftName, ordinal } from "./card";
import { guestQuery, type GuestRow, nextReward } from "./guests";
import { staffNames } from "./staff";
import type { LoyaltyDb } from "./supabase";

export const REPORTS = {
  rewards: "Rewards used",
  days: "Stamps by day",
  staff: "Stamps by staff member",
  guests: "Guest list",
} as const;
export type ReportKind = keyof typeof REPORTS;

export type ReportParams = { report?: string; from?: string; to?: string };
export type ReportRequest = { kind: ReportKind; period: Period };

export function readReportRequest(params: ReportParams, today: string): ReportRequest {
  const kind = (Object.keys(REPORTS) as ReportKind[]).find((k) => k === params.report) ?? "rewards";
  return { kind, period: periodFrom(params, monthToDate(today)) };
}

export function reportQuery({ kind, period }: ReportRequest): URLSearchParams {
  return new URLSearchParams({ report: kind, from: period.from, to: period.to });
}

type Context = { db: LoyaltyDb; currency: Currency; words: Words; today: string };

export async function buildReport(request: ReportRequest, context: Context): Promise<ReportTable> {
  switch (request.kind) {
    case "rewards":
      return rewardsReport(request.period, context);
    case "days":
      return daysReport(request.period, context);
    case "staff":
      return staffReport(request.period, context);
    case "guests":
      return guestsReport(context);
  }
}

const money = (minor: number, currency: string): MoneyCell => ({ minor, currency });
const periodText = (p: Period) => `${date(p.from)} to ${date(p.to)}`;
const count = (n: number) => n.toLocaleString("en-US");
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const WHY = { card: "", birthday: "Birthday treat: ", referral: "For a friend: " } as const;

async function rewardsReport(period: Period, { db, currency, words }: Context) {
  const [used, name] = await Promise.all([
    selectAll((a, b) =>
      db
        .from("rewards_used")
        .select("*")
        .gte("used_on", period.from)
        .lte("used_on", period.to)
        .order("used_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
    staffNames(db),
  ]);
  let total = 0;
  const body: Cell[][] = used.map((r) => {
    const discount = r.discount_minor ?? 0;
    total += discount;
    const source = r.source as keyof typeof WHY;
    const gift = giftName({ ...r, kind: r.kind as Gift["kind"], max_minor: null }, currency);
    return [
      date(r.used_on),
      r.guest_name ?? "",
      source === "card"
        ? `${ordinal(r.visit_no ?? 0)} ${words.visit}: ${gift}`
        : WHY[source] + gift,
      name(r.used_by),
      r.kind === "item" ? "" : money(r.bill_minor ?? 0, currency),
      r.kind === "item" ? "" : money(discount, currency),
    ];
  });
  return {
    slug: "rewards-used",
    title: REPORTS.rewards,
    subtitle: `${periodText(period)}, ${count(used.length)} used`,
    columns: [
      { label: "Date" },
      { label: "Guest" },
      { label: "Reward" },
      { label: "Given by" },
      { label: capital(words.bill), numeric: true },
      { label: "Discount", numeric: true },
    ],
    rows: body,
    total: ["Total", "", "", "", "", money(total, currency)],
  } satisfies ReportTable;
}

type VisitRow = {
  date: string;
  staff_id: string;
  status: string;
  bill_minor: number;
  discount_minor: number;
};

function visitsIn(db: LoyaltyDb, period: Period): Promise<VisitRow[]> {
  return selectAll((a, b) =>
    db
      .from("visits")
      .select("date, staff_id, status, bill_minor, discount_minor")
      .gte("date", period.from)
      .lte("date", period.to)
      .order("date", { ascending: false })
      .order("id")
      .range(a, b),
  );
}

export type Sum = { stamps: number; cancelled: number; bills: number; discounts: number };

/** Stamps, bills and discounts per key; cancelled stamps are only counted. */
export function sumBy(visits: VisitRow[], key: (v: VisitRow) => string): Map<string, Sum> {
  const sums = new Map<string, Sum>();
  for (const v of visits) {
    const sum = sums.get(key(v)) ?? { stamps: 0, cancelled: 0, bills: 0, discounts: 0 };
    if (v.status === "void") sum.cancelled += 1;
    else {
      sum.stamps += 1;
      sum.bills += v.bill_minor;
      sum.discounts += v.discount_minor;
    }
    sums.set(key(v), sum);
  }
  return sums;
}

function sumTable(
  visits: VisitRow[],
  first: string,
  body: [string, Sum][],
  { currency, words }: Context,
): Pick<ReportTable, "columns" | "rows" | "total"> {
  const line = (label: string, s: Sum): Cell[] => [
    label,
    count(s.stamps),
    count(s.cancelled),
    money(s.bills, currency),
    money(s.discounts, currency),
  ];
  const all = sumBy(visits, () => "all").get("all");
  return {
    columns: [
      { label: first },
      { label: "Stamps", numeric: true },
      { label: "Cancelled", numeric: true },
      { label: `${capital(words.bill)}s`, numeric: true },
      { label: "Discounts", numeric: true },
    ],
    rows: body.map(([label, sum]) => line(label, sum)),
    total: all ? line("Total", all) : undefined,
  };
}

async function daysReport(period: Period, context: Context): Promise<ReportTable> {
  const visits = await visitsIn(context.db, period);
  const days = [...sumBy(visits, (v) => v.date)].map(
    ([day, sum]) => [date(day), sum] as [string, Sum],
  );
  return {
    slug: "stamps-by-day",
    title: REPORTS.days,
    subtitle: periodText(period),
    ...sumTable(visits, "Date", days, context),
  };
}

async function staffReport(period: Period, context: Context): Promise<ReportTable> {
  const [visits, name] = await Promise.all([visitsIn(context.db, period), staffNames(context.db)]);
  const people = [...sumBy(visits, (v) => name(v.staff_id))].sort(
    (a, b) => b[1].stamps - a[1].stamps || a[0].localeCompare(b[0]),
  );
  return {
    slug: "stamps-by-staff",
    title: REPORTS.staff,
    subtitle: periodText(period),
    ...sumTable(visits, "Name", people, context),
  };
}

async function guestsReport({ db, currency, words, today }: Context): Promise<ReportTable> {
  const guests = await selectAll<GuestRow>(
    (a, b) =>
      guestQuery(db, { search: "", show: "all", today }).range(a, b) as unknown as PromiseLike<{
        data: GuestRow[];
        error: null;
      }>,
  );
  return {
    slug: "guest-list",
    title: REPORTS.guests,
    subtitle: `${count(guests.length)} guests on ${date(today)}`,
    columns: [
      { label: "Name" },
      { label: "Phone" },
      { label: "Code" },
      { label: "Stamps", numeric: true },
      { label: "Next reward" },
      { label: capital(words.visits), numeric: true },
      { label: `Last ${words.visit}` },
      { label: "Messages" },
    ],
    rows: guests.map((g) => [
      g.name,
      g.phone ? formatPhone(g.phone) : "",
      g.code,
      `${g.stamps} of ${g.card_size}`,
      nextReward(g, currency, words),
      count(g.visits),
      g.last_visit ? date(g.last_visit) : "",
      g.consent ? "Agreed" : "Said no",
    ]),
  };
}
