import { todayIso } from "@corex/product/format";
import { pdfResponse } from "@corex/product/pdf";
import { DEMO_EXPORT_ROWS } from "@corex/product/demo";
import { renderBusinessReport } from "@corex/pdf/business-report";
import { XLSX_TYPE } from "@corex/core/xlsx";
import { words } from "@/words";
import { getBusiness, getShow } from "../business";
import { demoInstance } from "../demo";
import { noteExport } from "../exports";
import { loadSeller } from "../documents";
import { getSettings, letterhead } from "../org";
import { PAPER_FONTS } from "../paper-fonts";
import type { FinanceDb } from "../supabase";
import { buildSheet } from "../reports";
import { payrollSheet } from "./payroll";
import { serverSource } from "./source-server";
import { reportExcel } from "./excel";
import { reportPaper } from "./paper";
import { type ReportKind, type ReportParams, readRequest } from "../report-request";
import type { Sheet } from "./sheet";

/** The report for an address. The screen and the files both come through here (FIN-08). */
export async function loadReport(db: FinanceDb, kind: ReportKind, params: ReportParams) {
  const [business, settings, show] = await Promise.all([getBusiness(), getSettings(), getShow()]);
  const request = readRequest(kind, params, todayIso(settings.timezone), business);
  const about = { request, business, show };
  const sheet =
    kind === "payroll"
      ? await payrollSheet(db, about)
      : await buildSheet({ source: serverSource(db), ...about });
  return { ...about, sheet };
}

/** A report as a PDF or Excel file, never kept by a browser. */
export async function reportFile(
  db: FinanceDb,
  sheet: Sheet,
  format: string | undefined,
  days: string[],
): Promise<Response> {
  if (demoInstance() && sheet.rows.length > DEMO_EXPORT_ROWS)
    return new Response(words.reports.demoLimit(DEMO_EXPORT_ROWS), {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  await noteExport(db, sheet.title, format === "xlsx" ? "xlsx" : "pdf", days);
  const org = await letterhead();
  const name = [sheet.slug, ...new Set(days)].join("-").replace(/[^\w.-]/g, "_");
  if (format === "xlsx")
    return new Response(new Uint8Array(reportExcel(sheet, org.orgName)), {
      headers: {
        "Content-Type": XLSX_TYPE,
        "Content-Disposition": `attachment; filename="${name}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  const [seller, settings, show] = await Promise.all([loadSeller(db), getSettings(), getShow()]);
  const pdf = await renderBusinessReport(
    reportPaper(
      sheet,
      { ...seller, color: seller.look.color },
      show,
      show.day(todayIso(settings.timezone)),
    ),
    PAPER_FONTS,
  );
  return pdfResponse(pdf, `${name}.pdf`);
}
