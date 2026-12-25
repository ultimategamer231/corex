import { formatCell } from "@corex/product/report-format";
import { type Cell as ReportCell, type ReportTable, totalRows } from "@corex/product/report-table";
import { cn } from "@corex/ui/lib/utils";
import { Cell, Head, HotelTable, Total } from "./table";

/** Longer lists are for the PDF and Excel. */
const ON_SCREEN = 100;

/** A difference or money given back stands out, on paper too: it has a minus. */
const below = (cell: ReportCell | undefined) => typeof cell === "object" && cell.minor < 0;
/** A long reason or name breaks; days, numbers and money stay on one line. */
const isLong = (cell: ReportCell) => typeof cell === "string" && cell.length > 18;

/** A report on screen: the same table as its PDF and Excel file. */
export function ReportRows({ table }: { table: ReportTable }) {
  const totals = totalRows(table);
  return (
    <>
      <HotelTable label={table.title} bare>
        <Head columns={table.columns.map((c) => ({ label: c.label, right: c.numeric ?? false }))} />
        <tbody>
          {table.rows.slice(0, ON_SCREEN).map((row, r) => (
            <tr key={r}>
              {row.map((cell, i) => (
                <Cell
                  key={i}
                  right={table.columns[i]?.numeric ?? false}
                  className={cn(
                    i === 0 && "font-semibold",
                    isLong(cell) ? "min-w-44 wrap-anywhere" : "whitespace-nowrap",
                    below(cell) && "text-danger",
                  )}
                >
                  {formatCell(cell)}
                </Cell>
              ))}
            </tr>
          ))}
        </tbody>
        {totals.map((row, r) => (
          <Total
            key={r}
            cells={row.map((cell, i) => (
              <span key={i} className={cn("whitespace-nowrap", below(cell) && "text-danger")}>
                {formatCell(cell)}
              </span>
            ))}
          />
        ))}
      </HotelTable>
      {table.rows.length > ON_SCREEN ? (
        <p className="text-sm text-muted">
          The first {ON_SCREEN} of {table.rows.length.toLocaleString("en-US")}. The PDF and the
          Excel file have all of them.
        </p>
      ) : null}
    </>
  );
}
