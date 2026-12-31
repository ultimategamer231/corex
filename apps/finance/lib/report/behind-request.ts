// Which figure of a report somebody opened (FIN-30), read from the address: on the server and on a
// device without internet.
import { isUuid } from "@corex/product/ids";
import type { Period } from "@corex/product/report-table";
import { words } from "@/words";
import { pageHref } from "../page-href";
import type { Show } from "../show";
import { realDay } from "./period";
import {
  type Basis,
  CHOICES,
  isReport,
  placeOf,
  reportName,
  type ReportKind,
  type ReportParams,
} from "../report-request";

const W = words.reports;

/** What the database calls the reports whose figures open. */
export const OPENS: Partial<Record<ReportKind, string>> = {
  profit: "profit",
  balance: "balance",
  cash: "cash",
  owed: "customers",
  owing: "suppliers",
  customers: "sales_customer",
  products: "sales_item",
};

export type BehindRequest = {
  id: string | null;
  period: Period;
  basis: Basis;
  part: string | null;
  /** The project or branch it is about. */
  place?: string | undefined;
};
export function readBehind(report: string, query: ReportParams): BehindRequest | null {
  const [from, to] = [realDay(query.from), realDay(query.to)];
  const id = query.id === "none" ? null : query.id;
  if (!isReport(report) || !from || !to || id === undefined || (id !== null && !isUuid(id)))
    return null;
  const place = CHOICES[report].place ? placeOf(query.place) : undefined;
  if (CHOICES[report].place && !place) return null;
  const without = query.yearend === "without" && Boolean(CHOICES[report].yearEnd);
  return {
    id,
    period: { from, to },
    basis: query.basis === "paid" ? "paid" : "billed",
    ...(place ? { place } : {}),
    part: without
      ? "without_year_end"
      : query.part && /^[a-z]+$/.test(query.part)
        ? query.part
        : null,
  };
}

/** Under its name: the days and the way of counting, and the way back to the report. */
export function behindHead(
  report: ReportKind,
  { id, period: { from, to }, basis, part, place }: BehindRequest,
  { currency, kind }: { currency: string; kind: string },
  show: Show,
) {
  const { of, basis: hasBasis } = CHOICES[report];
  const without = part === "without_year_end";
  return {
    back: {
      href:
        of === "day"
          ? `/reports/${report}?day=${to}${without ? "&yearend=without" : ""}`
          : pageHref(`/reports/${report}`, {
              period: "own",
              from,
              to,
              basis: hasBasis ? basis : undefined,
              yearend: without ? "without" : undefined,
              // What a whole project came to stands in the list of all of them.
              place: id ? place : undefined,
            })(1),
      label: reportName(report, kind),
    },
    description: [
      of === "day" ? W.on(show.day(to)) : W.between(show.day(from), show.day(to)),
      W.inCurrency(currency),
      ...(hasBasis ? [W.basisAbout[basis]] : []),
      ...(without ? [words.closing.withoutAbout] : []),
    ].join(", "),
  };
}
