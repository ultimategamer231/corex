import { monthToDate, periodFrom } from "@corex/product/period";
import type { Period, ReportTable } from "@corex/product/report-table";
import {
  cashReport,
  doctorsReport,
  labReport,
  medicinesReport,
  refundsReport,
  type ReportKind,
  servicesReport,
  unpaidReport,
  visitsReport,
  wardsReport,
} from "./reports";
import type { ClinicDb } from "./supabase";

export type ReportParams = { report?: string; from?: string; to?: string };

export type ReportRequest = { kind: ReportKind; period: Period };

/**
 * The report and period asked for, out of the ones this person may see (`reportsFor`). Null
 * without any. The cash report defaults to today.
 */
export function readReportRequest(
  params: ReportParams,
  today: string,
  allowed: readonly ReportKind[],
): ReportRequest | null {
  const kind = allowed.find((k) => k === params.report) ?? allowed[0];
  if (!kind) return null;
  const fallback = kind === "cash" ? { from: today, to: today } : monthToDate(today);
  return { kind, period: periodFrom(params, fallback) };
}

export function reportQuery(r: ReportRequest): URLSearchParams {
  return new URLSearchParams({ report: r.kind, from: r.period.from, to: r.period.to });
}

/** The screen and the exports both build the table here, so their numbers agree. */
export async function buildReport(
  db: ClinicDb,
  r: ReportRequest,
  timezone: string,
): Promise<ReportTable> {
  switch (r.kind) {
    case "cash":
      return cashReport(db, r.period, timezone);
    case "services":
      return servicesReport(db, r.period);
    case "unpaid":
      return unpaidReport(db, timezone);
    case "refunds":
      return refundsReport(db, r.period, timezone);
    case "visits":
      return visitsReport(db, r.period);
    case "doctors":
      return doctorsReport(db, r.period);
    case "lab":
      return labReport(db, r.period, timezone);
    case "wards":
      return wardsReport(db, r.period);
    case "medicines":
      return medicinesReport(db, r.period, timezone);
  }
}
