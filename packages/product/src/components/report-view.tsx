import { buttonVariants } from "@corex/ui/components/button";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { DEMO_EXPORT_ROWS } from "../demo";
import { formatCell } from "../report-format";
import { type Cell, type ReportTable, totalRows } from "../report-table";

type Props = {
  table: ReportTable;
  /** The export's address without the format; the same filters as the screen. */
  exportHref: string;
  /** On a public demo, long exports are refused (SPEC.md 11.3). */
  demo: boolean;
  empty?: string;
  /** How to make a demo export short enough. */
  shorter?: string;
};

/** A phone number stays on one line. */
const isPhone = (cell: Cell) => typeof cell === "string" && /^\+[\d ]+$/.test(cell);

/** A report on screen with its PDF and Excel downloads, all from the same table. */
export function ReportView({
  table,
  exportHref,
  demo,
  empty = "Nothing in this period.",
  shorter = "Choose a shorter period.",
}: Props) {
  const cells = (row: Cell[]) =>
    row.map((cell, i) => (
      <Td
        key={i}
        className={
          table.columns[i]?.numeric
            ? "text-right whitespace-nowrap"
            : i === 0 || isPhone(cell)
              ? "whitespace-nowrap"
              : undefined
        }
      >
        {formatCell(cell)}
      </Td>
    ));
  const joiner = exportHref.includes("?") ? "&" : "?";
  return (
    <section aria-labelledby="report-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="report-title" className="text-xl font-bold">
            {table.title}
          </h2>
          <p className="text-[15px] text-muted">{table.subtitle}</p>
        </div>
        {demo && table.rows.length > DEMO_EXPORT_ROWS ? (
          <p className="text-sm text-muted">
            Demo exports are limited to {DEMO_EXPORT_ROWS} rows. {shorter}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {(["pdf", "xlsx"] as const).map((format) => (
              <a
                key={format}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
                href={`${exportHref}${joiner}format=${format}`}
              >
                Download {format === "pdf" ? "PDF" : "Excel"}
              </a>
            ))}
          </div>
        )}
      </div>
      {table.rows.length === 0 ? (
        <p className="text-muted">{empty}</p>
      ) : (
        <TableScroll label={table.title}>
          <Table>
            <thead>
              <tr>
                {table.columns.map((c) => (
                  <Th key={c.label} className={c.numeric ? "text-right" : undefined}>
                    {c.label}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, r) => (
                <tr key={r}>{cells(row)}</tr>
              ))}
              {totalRows(table).map((row, r) => (
                <tr key={r} className="font-bold">
                  {cells(row)}
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </section>
  );
}
