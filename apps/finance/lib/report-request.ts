// What somebody asked a report for, read from the address of the page.
import { isUuid } from "@corex/product/ids";
import type { Period } from "@corex/product/report-table";
import { words } from "@/words";
import type { Business } from "./business";
import {
  comparedDay,
  comparedWith,
  namedPeriod,
  type PeriodName,
  PERIODS,
  realDay,
} from "./report/period";

const R = words.reports;

export const REPORT_GROUPS = {
  business: [
    "profit",
    "balance",
    "cash",
    "months",
    "grants",
    "projects",
    "branches",
    "stock",
    "things",
    "loans",
  ],
  people: ["owed", "owing", "customers", "products"],
  pay: ["tax", "payroll"],
  books: ["trial", "ledger", "account"],
} as const;
export type ReportKind = (typeof REPORT_GROUPS)[keyof typeof REPORT_GROUPS][number];
export const REPORT_KINDS: readonly ReportKind[] = Object.values(REPORT_GROUPS).flat();
export const isReport = (kind: string | undefined): kind is ReportKind =>
  REPORT_KINDS.some((k) => k === kind);

/** An NGO reads its reports under the names its donors and auditors know. */
export const reportName = (kind: ReportKind, business: string): string =>
  (business === "ngo" ? (R.ngoNames as Partial<Record<ReportKind, string>>)[kind] : undefined) ??
  R.names[kind];
export const reportHint = (kind: ReportKind, business: string): string =>
  (business === "ngo" ? (R.ngoHints as Partial<Record<ReportKind, string>>)[kind] : undefined) ??
  R.hints[kind];

/** What is left at the end: an NGO makes no profit. */
export const resultWords = (business: string) =>
  business === "ngo"
    ? { good: R.ngo.theProfit, bad: R.ngo.theLoss }
    : { good: R.theProfit, bad: R.theLoss };

/** The reports by project and by branch are added up in the database, never on a device. */
export type PlaceKind = "projects" | "branches";
export const isPlaces = (kind: string): kind is PlaceKind =>
  kind === "projects" || kind === "branches";

export type Basis = "billed" | "paid";
export type Compare = "before" | "year";

/** Which choices a report has. */
export const CHOICES: Record<
  ReportKind,
  {
    of: "period" | "day";
    basis?: true;
    compare?: true;
    account?: "own" | "any";
    by?: true;
    /** With or without the entries of the outside accountant (FIN-85). */
    yearEnd?: true;
    /** One project or branch by itself; compared with another time only then. */
    place?: true;
  }
> = {
  profit: { of: "period", basis: true, compare: true, yearEnd: true },
  balance: { of: "day", compare: true, yearEnd: true },
  cash: { of: "period", compare: true },
  months: { of: "period", basis: true },
  projects: { of: "period", basis: true, compare: true, place: true },
  branches: { of: "period", basis: true, compare: true, place: true },
  grants: { of: "day" },
  stock: { of: "day" },
  things: { of: "day" },
  loans: { of: "day" },
  owed: { of: "day", by: true },
  owing: { of: "day", by: true },
  customers: { of: "period", basis: true, compare: true },
  products: { of: "period", basis: true, compare: true },
  tax: { of: "period" },
  payroll: { of: "period" },
  trial: { of: "day", yearEnd: true },
  ledger: { of: "period", account: "any" },
  account: { of: "period", account: "own" },
};

const USUAL: Partial<Record<ReportKind, Exclude<PeriodName, "own">>> = {
  months: "twelve-months",
  payroll: "twelve-months",
  customers: "this-year",
  products: "this-year",
  projects: "this-year",
};

export type ReportParams = Partial<
  Record<
    | "period"
    | "from"
    | "to"
    | "day"
    | "basis"
    | "compare"
    | "by"
    | "account"
    | "contact"
    | "id"
    | "part"
    | "yearend"
    | "place"
    | "page"
    | "format",
    string
  >
>;

export type ReportRequest = {
  kind: ReportKind;
  periodName: PeriodName;
  /** For a report of one day, both are that day. */
  period: Period;
  basis: Basis;
  compare: Compare | null;
  /** The time or day it is compared with. */
  other: Period | null;
  by: "contact" | "document";
  /** Left out: what the outside accountant booked at the end of a year. */
  withoutYearEnd: boolean;
  account: string | undefined;
  contact: string | undefined;
  /** A project or branch, or "none" for what has no label. */
  place: string | undefined;
};

export const placeOf = (asked: string | undefined) =>
  asked === "none" || isUuid(asked) ? asked : undefined;

/** Everything asked for, with something sensible for what is missing or wrong. */
export function readRequest(
  kind: ReportKind,
  params: ReportParams,
  today: string,
  {
    year_first_month: firstMonth,
    report_basis,
  }: Pick<Business, "year_first_month" | "report_basis">,
): ReportRequest {
  const choices = CHOICES[kind];
  const [from, to] = [realDay(params.from), realDay(params.to)];
  // An address with days and no name of a period, such as an older link, means those days.
  const periodName =
    PERIODS.find((p) => p === params.period) ??
    (from && to ? "own" : (USUAL[kind] ?? "this-month"));
  let period: Period;
  if (choices.of === "day") {
    const day = realDay(params.day) ?? to ?? today;
    period = { from: day, to: day };
  } else if (periodName === "own") {
    const month = namedPeriod("this-month", today, firstMonth);
    const [a, b] = [from ?? month.from, to ?? month.to];
    period = a <= b ? { from: a, to: b } : { from: b, to: a };
  } else period = namedPeriod(periodName, today, firstMonth);
  const place = choices.place ? placeOf(params.place) : undefined;
  const compare =
    choices.compare &&
    (!choices.place || place !== undefined) &&
    (params.compare === "before" || params.compare === "year")
      ? params.compare
      : null;
  let other: Period | null = null;
  if (compare && choices.of === "period") other = comparedWith(period, compare);
  else if (compare) {
    const day = comparedDay(period.to, compare);
    other = { from: day, to: day };
  }
  return {
    kind,
    periodName,
    period,
    basis: params.basis === "paid" || params.basis === "billed" ? params.basis : report_basis,
    compare,
    other,
    withoutYearEnd: choices.yearEnd === true && params.yearend === "without",
    by: params.by === "document" ? "document" : "contact",
    account: isUuid(params.account) ? params.account : undefined,
    contact: isUuid(params.contact) ? params.contact : undefined,
    place,
  };
}

/** The same choices as an address, for pages, files and links. Days are written out. */
export function choicesOf(r: ReportRequest): Record<string, string | undefined> {
  const { of, basis, by, account } = CHOICES[r.kind];
  return {
    ...(of === "day"
      ? { day: r.period.to }
      : r.periodName === "own"
        ? { period: "own", from: r.period.from, to: r.period.to }
        : { period: r.periodName }),
    basis: basis ? r.basis : undefined,
    compare: r.compare ?? undefined,
    yearend: r.withoutYearEnd ? "without" : undefined,
    by: by && r.by === "document" ? "document" : undefined,
    account: account ? r.account : undefined,
    contact: by ? r.contact : undefined,
    place: r.place,
  };
}

/** Where the reports of the earlier version are now. */
export const OLD_NAMES: Record<string, ReportKind> = {
  summary: "months",
  categories: "profit",
  payroll: "payroll",
  statement: "account",
};
