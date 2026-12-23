import { buildXlsx, XLSX_TYPE } from "@corex/core/xlsx";
import { renderReportPdf } from "@corex/pdf";
import { DEMO_EXPORT_ROWS } from "./demo";
import { pdfResponse } from "./pdf";
import { formatCell, toSheet } from "./report-format";
import { type ReportTable, totalRows } from "./report-table";

type Options = {
  table: ReportTable;
  /** The request's filters: `format` picks Excel, the dates go in the file name. */
  params: Record<string, string>;
  org: Parameters<typeof renderReportPdf>[0]["org"];
  timezone: string;
  /** On a public demo, long exports are refused (SPEC.md 11.3). */
  demo: boolean;
};

/** A report as an Excel or PDF download, from the same table as the screen (FIN-08). */
export async function reportResponse(options: Options): Promise<Response> {
  const { table, params, org, timezone, demo } = options;
  if (demo && table.rows.length > DEMO_EXPORT_ROWS) {
    return new Response(
      `Demo exports are limited to ${DEMO_EXPORT_ROWS} rows. Choose a shorter period.`,
      { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );
  }
  const name = [table.slug, params.from, params.to]
    .filter(Boolean)
    .join("-")
    .replace(/[^\w.-]/g, "_");
  if (params.format === "xlsx") {
    return new Response(new Uint8Array(buildXlsx(toSheet(table, org.orgName))), {
      headers: {
        "Content-Type": XLSX_TYPE,
        "Content-Disposition": `attachment; filename="${name}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  }
  const pdf = await renderReportPdf({
    org,
    timezone,
    title: table.title,
    subtitle: table.subtitle,
    columns: table.columns,
    rows: table.rows.map((r) => r.map(formatCell)),
    totals: totalRows(table).map((r) => r.map(formatCell)),
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `${name}.pdf`);
}
