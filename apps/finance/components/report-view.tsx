import { DEMO_EXPORT_ROWS } from "@corex/product/demo";
import { formatCell } from "@corex/product/report-format";
import { type Cell, type ReportTable, totalRows } from "@corex/product/report-table";
import { buttonVariants } from "@corex/ui/components/button";
import { Download } from "lucide-react";
import { pageOf } from "@/lib/pages";
import { words } from "@/words";
import { Card, CardHead } from "./card";
import { Pages } from "./pages";
import { Table, TableScroll, Td, Th } from "./table";

const W = words.reports;

/**
 * A report with its PDF and Excel files, all from the same table (FIN-08). Long ones are
 * shown in pages of ten; the totals under them, and the files, always hold everything.
 */
export function ReportView({
  table,
  exportHref,
  demo,
  page,
  hrefFor,
}: {
  table: ReportTable;
  /** The address of the files without the format; the same choices as the screen. */
  exportHref: string;
  /** On a public demo, long files are refused (SPEC.md 11.3). */
  demo: boolean;
  page: number;
  /** Another page of the same report, where it is not on the page of reports. */
  hrefFor?: (page: number) => string;
}) {
  const cells = (row: Cell[]) =>
    row.map((cell, i) => (
      <Td
        key={i}
        numeric={table.columns[i]?.numeric ?? false}
        className={i === 0 ? "whitespace-nowrap" : undefined}
      >
        {formatCell(cell)}
      </Td>
    ));
  const totals = totalRows(table);
  const query = exportHref.split("?")[1] ?? "";
  const head = (
    <CardHead id="report-title" title={table.title}>
      {demo && table.rows.length > DEMO_EXPORT_ROWS ? (
        <p className="text-sm text-muted">{W.demoLimit(DEMO_EXPORT_ROWS)}</p>
      ) : (
        <div className="flex flex-wrap gap-2 print:hidden">
          {(["pdf", "xlsx"] as const).map((format) => (
            <a
              key={format}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              href={`${exportHref}${query ? "&" : "?"}format=${format}`}
            >
              <Download className="size-4" aria-hidden="true" />
              <span className="sr-only">{W.downloadAs} </span>
              {W.download[format]}
            </a>
          ))}
        </div>
      )}
      <p className="w-full text-[15px] text-muted">{table.subtitle}</p>
    </CardHead>
  );
  if (table.rows.length === 0)
    return (
      <Card aria-labelledby="report-title">
        {head}
        <p className="px-4 pb-5 text-muted sm:px-6">{W.none}</p>
      </Card>
    );
  return (
    <section aria-labelledby="report-title">
      <TableScroll
        label={table.title}
        head={head}
        foot={
          <Pages
            label={table.title}
            page={page}
            total={table.rows.length}
            hrefFor={
              hrefFor ??
              ((p) => {
                const to = new URLSearchParams(query);
                if (p > 1) to.set("page", String(p));
                return `/reports?${to.toString()}`;
              })
            }
          />
        }
      >
        <Table>
          <thead>
            <tr>
              {table.columns.map((c) => (
                <Th key={c.label} numeric={c.numeric ?? false}>
                  {c.label}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageOf(table.rows, page).map((row, r) => (
              <tr key={r}>{cells(row)}</tr>
            ))}
          </tbody>
          {totals.length > 0 ? (
            <tfoot>
              {totals.map((row, r) => (
                <tr key={r}>{cells(row)}</tr>
              ))}
            </tfoot>
          ) : null}
        </Table>
      </TableScroll>
    </section>
  );
}
