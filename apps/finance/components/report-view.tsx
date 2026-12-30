import { cn } from "@corex/ui/lib/utils";
import { DEMO_EXPORT_ROWS } from "@corex/product/demo";
import { buttonVariants } from "@corex/ui/components/button";
import { Download } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import { getShow } from "@/lib/business";
import { demoInstance } from "@/lib/demo";
import { pageOf } from "@/lib/pages";
import type { Row, Sheet } from "@/lib/report/sheet";
import { written } from "@/lib/report/write";
import { words } from "@/words";
import { Card, CardHead } from "./card";
import { Pages } from "./pages";
import { Table, TableScroll, Td, Th } from "./table";

const W = words.reports;

/** A figure that opens: a thin line under it, which gets stronger under the pointer. */
const FIGURE =
  "inline-flex min-h-11 min-w-11 items-center underline decoration-border-strong underline-offset-4 hover:text-primary hover:decoration-primary";

const LOOK: Record<Row["look"], string> = {
  head: "[&>*]:border-b-0 [&>*]:pt-5 [&>*]:pb-1.5 [&>*]:font-semibold [&>*]:text-ink-soft",
  line: "",
  sum: "[&>td]:border-t [&>td]:border-border-strong [&>td]:font-semibold",
  // Two lines under the figure that counts, as accountants draw them.
  result:
    "[&>td]:border-t [&>td]:border-t-ink [&>td]:border-b-[3px]! [&>td]:border-b-ink [&>td]:border-double [&>td]:bg-surface [&>td]:py-3 [&>td]:text-base [&>td]:font-bold last:[&>td]:border-b-0!",
};

/** The PDF and the Excel file of a report, from the same choices as the screen. */
export function ReportFiles({ href, rows }: { href: string; rows: number }) {
  if (demoInstance() && rows > DEMO_EXPORT_ROWS)
    return <p className="text-sm text-muted">{W.demoLimit(DEMO_EXPORT_ROWS)}</p>;
  return (
    <div className="flex flex-wrap gap-2 max-sm:order-last max-sm:mt-1 print:hidden">
      {(["pdf", "xlsx"] as const).map((format) => (
        <a
          key={format}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
          href={`${href}${href.includes("?") ? "&" : "?"}format=${format}`}
        >
          <Download className="size-4" aria-hidden="true" />
          <span className="sr-only">{W.downloadAs} </span>
          {W.download[format]}
        </a>
      ))}
    </div>
  );
}

/**
 * A report on the screen. A list shows ten rows at a time, its totals always count all of
 * them; a report that is read as one page is shown whole. Every figure that is made of
 * entries opens them (FIN-30).
 */
export async function ReportSheet({
  sheet,
  files,
  page,
  hrefFor,
  day = false,
  heading,
}: {
  /** The heading of the page. */
  heading?: string;
  sheet: Sheet;
  /** The address of its files; the format is added. */
  files: string;
  page: number;
  hrefFor: (page: number) => string;
  /** A report of one day, for the words when it is empty. */
  day?: boolean;
}) {
  const show = await getShow();
  const [plus = -1, minus = -1] = sheet.oneOnPhone ?? [];
  const minorOf = (cell: Row["cells"][number] | undefined) =>
    typeof cell === "object" && cell !== null && "minor" in cell ? cell.minor : null;
  /** Both columns as one, for a phone. */
  const both = (row: Row) => {
    const [more, less] = [minorOf(row.cells[plus]), minorOf(row.cells[minus])];
    if (more === null && less === null) return null;
    return written({ minor: (more ?? 0) - (less ?? 0) }, sheet, show);
  };
  const drawn = (row: Row, key: string | number) => {
    if (row.look === "head")
      return (
        <tr key={key} className={LOOK.head}>
          <th
            scope="colgroup"
            colSpan={sheet.columns.length}
            className="px-2.5 text-left sm:px-3.5"
          >
            {written(row.cells[0], sheet, show)}
          </th>
        </tr>
      );
    const name = row.cells.find((c) => typeof c === "string") ?? "";
    return (
      <tr key={key} className={LOOK[row.look]}>
        {sheet.columns.map((c, i) => {
          const text = written(row.cells[i], sheet, show);
          const cell = row.cells[i];
          // Nothing stands behind a zero.
          const empty = typeof cell === "object" && cell !== null && "minor" in cell && !cell.minor;
          const href = empty ? null : row.links?.[i];
          const figure = c.kind !== "text" && c.kind !== "day";
          const field = (
            <Td
              key={i}
              numeric={figure}
              className={cn(
                c.wide && "@max-xl:hidden",
                c.kind === "day" && "whitespace-nowrap",
                href && "py-0",
              )}
            >
              {href && text ? (
                <Link
                  href={href}
                  {...(figure ? { "aria-label": W.openNumber(String(name), text) } : {})}
                  className={
                    figure
                      ? cn(FIGURE, "justify-end")
                      : "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2"
                  }
                >
                  {text}
                </Link>
              ) : (
                text
              )}
            </Td>
          );
          return i === minus ? (
            <Fragment key={i}>
              {field}
              <Td numeric className="@xl:hidden">
                {both(row)}
              </Td>
            </Fragment>
          ) : (
            field
          );
        })}
      </tr>
    );
  };
  const narrow = sheet.columns.filter((c) => !c.wide).length + (sheet.oneOnPhone ? 1 : 0) > 3;
  const head = (
    // The page has the name of the report as its heading; the sheet then starts with the time.
    <CardHead id="report-title" title={sheet.title === heading ? sheet.when : sheet.title}>
      {sheet.rows.length > 0 ? <ReportFiles href={files} rows={sheet.rows.length} /> : null}
      <p className="w-full text-[15px] text-muted first-letter:uppercase">
        {(sheet.title === heading ? [sheet.how] : [sheet.when, sheet.how]).join(", ")}
      </p>
    </CardHead>
  );
  if (sheet.rows.length === 0)
    return (
      <Card aria-labelledby="report-title">
        {head}
        <p className="px-4 pb-5 sm:px-6">{day ? W.noneDay : W.none}</p>
      </Card>
    );
  return (
    <section aria-labelledby="report-title" className="@container flex flex-col gap-5">
      <TableScroll
        label={sheet.title}
        head={head}
        foot={
          sheet.list ? (
            <Pages label={sheet.title} page={page} total={sheet.rows.length} hrefFor={hrefFor} />
          ) : null
        }
      >
        <Table
          className={
            // Four columns fit on a phone, or beside the menu on a tablet, with less room around them.
            narrow
              ? "@max-xl:text-[13px] @max-xl:[&_:is(td,th)]:px-1.5! @max-xl:[&_:is(td,th):first-child]:pl-4! @max-xl:[&_:is(td,th):last-child]:pr-4! @max-xl:[&_td]:text-[13px]!"
              : undefined
          }
        >
          <thead>
            <tr>
              {sheet.columns.map((c, i) => (
                <Fragment key={c.label}>
                  <Th
                    numeric={c.kind !== "text" && c.kind !== "day"}
                    className={cn(c.wide && "@max-xl:hidden", narrow ? "@xl:min-w-20" : "min-w-20")}
                  >
                    {c.label}
                  </Th>
                  {i === minus ? (
                    <Th numeric className="@xl:hidden">
                      {W.amount}
                    </Th>
                  ) : null}
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>{(sheet.list ? pageOf(sheet.rows, page) : sheet.rows).map(drawn)}</tbody>
          {sheet.foot.length > 0 ? <tfoot>{sheet.foot.map(drawn)}</tfoot> : null}
        </Table>
      </TableScroll>
      {sheet.extra ? (
        <Card className="max-w-2xl p-4 sm:p-6" aria-labelledby="report-extra">
          <h2 id="report-extra" className="font-display text-[17px] font-bold">
            {sheet.extra.title}
          </h2>
          <dl className="mt-3 divide-y divide-border">
            {sheet.extra.rows.map(([label, minor, strong]) => (
              <div
                key={label}
                className={cn("flex justify-between gap-4 py-2.5", strong && "font-semibold")}
              >
                <dt>{label}</dt>
                <dd className="whitespace-nowrap">{show.amount(minor, sheet.currency)}</dd>
              </div>
            ))}
          </dl>
        </Card>
      ) : null}
      {sheet.note ? <p className="text-sm text-muted">{sheet.note}</p> : null}
    </section>
  );
}
