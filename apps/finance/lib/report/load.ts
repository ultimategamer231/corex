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
import { grantsSheet } from "./grants";
import { payrollSheet } from "./payroll";
import { placesSheet } from "./places";
import { stockSheet } from "./stock";
import { loansSheet, thingsSheet } from "./things";
import { serverSource } from "./source-server";
import { reportExcel } from "./excel";
import { reportPaper } from "./paper";
import { isPlaces, type ReportKind, type ReportParams, readRequest } from "../report-request";
import type { Sheet } from "./sheet";

/** The report for an address. The screen and the files both come through here (FIN-08). */
export async function loadReport(db: FinanceDb, kind: ReportKind, params: ReportParams) {
  const [business, settings, show] = await Promise.all([getBusiness(), getSettings(), getShow()]);
  const request = readRequest(kind, params, todayIso(settings.timezone), business);
  const about = { request, business, show };
  const sheet =
    kind === "payroll"
      ? await payrollSheet(db, about)
      : kind === "stock"
        ? await stockSheet(db, about)
        : kind === "grants"
          ? await grantsSheet(db, about)
          : kind === "things"
            ? await thingsSheet(db, about)
            : kind === "loans"
              ? await loansSheet(db, about)
              : isPlaces(kind)
                ? await placesSheet(db, { source: serverSource(db), ...about })
                : await buildSheet({ source: serverSource(db), ...about });
  return { ...about, sheet };
}

/** About a hundred pages; longer ones take too long to make, and nobody reads them on paper. */
const PDF_ROWS = 2_000;
/** The most an answer of the server can carry. */
const EXCEL_ROWS = 100_000;

/** A report as a PDF or Excel file, never kept by a browser. */
export async function reportFile(
  db: FinanceDb,
  sheet: Sheet,
  format: string | undefined,
  days: string[],
): Promise<Response> {
  const refuse = (status: number, why: string) =>
    new Response(why, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const size = sheet.rows.length;
  if (demoInstance() && size > DEMO_EXPORT_ROWS)
    return refuse(403, words.reports.demoLimit(DEMO_EXPORT_ROWS));
  if (format !== "xlsx" && size > PDF_ROWS) return refuse(413, words.reports.longPdf(size));
  if (size > EXCEL_ROWS) return refuse(413, words.reports.longFile(size));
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
