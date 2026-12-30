// A document on the screen, with the same words, figures, look and color as its PDF
// (packages/pdf/src/business-paper.tsx). On a phone the figures of a row stand under it.
import type { BusinessPaper, PaperTable } from "@corex/pdf/business-paper";
import { darkEnough, inkOn } from "@corex/pdf/paper-colors";
import { cn } from "@corex/ui/lib/utils";
import { CARD } from "@/components/card";

export function PaperSheet({ paper, level = 2 }: { paper: BusinessPaper; level?: 1 | 2 }) {
  const { layout, color } = paper;
  const plain = layout === "plain";
  const band = layout === "band";
  const strong = plain ? undefined : { backgroundColor: color, color: inkOn(color) };
  const Title = `h${level}` as const;
  return (
    <article
      aria-label={[paper.title, paper.number].filter(Boolean).join(" ")}
      className={cn(CARD, "overflow-hidden text-[15px] leading-[1.45] break-words")}
    >
      <header
        style={band ? strong : undefined}
        className={cn(
          "flex gap-x-8 gap-y-4 px-5 pt-7 sm:px-9 sm:pt-9",
          band ? "justify-between pb-6 sm:items-center sm:pt-7" : "justify-between",
          plain ? "flex-col" : "max-sm:flex-col-reverse",
        )}
      >
        <div className={cn("flex min-w-0 items-center gap-4", plain && "border-b border-ink pb-4")}>
          {paper.logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- the picture is in the page itself
            <img
              src={paper.logo}
              alt=""
              className={cn("max-h-16 max-w-40 object-contain", band && "rounded bg-white p-1.5")}
            />
          ) : null}
          <div className="min-w-0">
            <p className="text-lg leading-snug font-bold">{paper.seller.name}</p>
            {paper.seller.lines.map((line) => (
              <p key={line} className={cn("text-sm", !band && "text-muted")}>
                {line}
              </p>
            ))}
          </div>
        </div>
        <div className={cn("shrink-0", !plain && "sm:text-right")}>
          <Title
            className="font-display text-[30px] leading-tight font-bold"
            style={band ? { color: "inherit" } : plain ? undefined : { color: darkEnough(color) }}
          >
            {paper.title}
          </Title>
          {paper.number ? <p className="font-semibold">{paper.number}</p> : null}
        </div>
      </header>
      <div className="px-5 pt-7 pb-8 sm:px-9">
        {paper.stamp ? (
          <p
            className={cn(
              "mb-5 inline-block rounded border px-3 py-1.5 font-semibold",
              paper.stamp.wrong ? "border-danger text-danger" : "border-ink",
            )}
          >
            {[paper.stamp.text, paper.stamp.reason].filter(Boolean).join(": ")}
          </p>
        ) : null}
        <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          <div>
            <p className="text-sm text-muted">{paper.buyer.label}</p>
            <p className="font-semibold">{paper.buyer.name}</p>
            {paper.buyer.lines.map((line) => (
              <p key={line} className="whitespace-pre-line text-muted">
                {line}
              </p>
            ))}
          </div>
          <dl className="grid content-start gap-1">
            {paper.facts.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-muted">{label}</dt>
                <dd className="min-w-0 text-right">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        {paper.tables.map((table, i) => (
          <SheetTable key={i} table={table} />
        ))}
        <div className="mt-4 ml-auto grid max-w-sm gap-1.5 tabular-nums">
          {paper.totals.map((line) => (
            <p
              key={line.label}
              className={cn(
                "flex justify-between gap-4",
                line.strong ? "font-semibold" : "text-ink-soft",
              )}
            >
              <span>{line.label}</span>
              <span>{line.value}</span>
            </p>
          ))}
          {paper.box ? (
            <p
              style={strong}
              className={cn(
                "mt-2 flex items-center justify-between gap-4 rounded-lg px-4 py-3 font-semibold",
                plain && "border-[1.5px] border-ink",
              )}
            >
              <span>{paper.box.label}</span>
              <span className="font-display text-[22px] leading-tight font-bold">
                {paper.box.value}
              </span>
            </p>
          ) : null}
        </div>
        {paper.pay ? (
          <div className="mt-8 border-t border-dashed border-muted pt-5">
            <p className="font-semibold">{paper.pay.title}</p>
            <ul className="mt-2 grid gap-4 sm:grid-cols-3">
              {paper.pay.ways.map((way) => (
                <li key={way.lines.join()}>
                  <p className="font-semibold">{way.title}</p>
                  {way.lines.map((line) => (
                    <p key={line} className="text-muted">
                      {line}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
            <p className="mt-3">{paper.pay.reference}</p>
          </div>
        ) : null}
        {paper.mark ? (
          <div className="mt-6 flex items-center gap-4">
            {paper.mark.code ? (
              <svg
                viewBox={`0 0 ${paper.mark.code.size} ${paper.mark.code.size}`}
                className="size-24 shrink-0"
                aria-hidden="true"
              >
                <path d={paper.mark.code.path} fill="#000" />
              </svg>
            ) : null}
            <div className="min-w-0">
              <p className="font-semibold">{paper.mark.title}</p>
              {paper.mark.lines.map((line) => (
                <p key={line} className="text-muted">
                  {line}
                </p>
              ))}
            </div>
          </div>
        ) : null}
        {paper.words.map((text, i) => (
          <p key={text} className={cn("mt-5 whitespace-pre-line", i > 0 && "mt-2 text-muted")}>
            {text}
          </p>
        ))}
      </div>
    </article>
  );
}

function SheetTable({ table }: { table: PaperTable }) {
  const last = table.columns.length - 1;
  const between = (cells: string[]) =>
    cells.flatMap((text, i) => {
      const column = table.columns[i];
      if (i === 0 || i === last || !text || !column) return [];
      // "Quantity 6", but the name of a tax stands alone.
      return [/^[\d-]/.test(text) ? `${column.label} ${text}` : text];
    });
  const side = (i: number) => (table.columns[i]?.numeric ? "text-right" : "text-left");
  // What stands between the first and the last column is told under the first one on a phone.
  const middle = (i: number) => (i > 0 && i < last ? "max-sm:hidden" : undefined);
  const pad = "py-2.5 pl-4 first:pl-0";
  return (
    <div className="mt-7">
      {table.title ? <p className="mb-2 font-semibold">{table.title}</p> : null}
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-ink text-[13px] text-muted">
            {table.columns.map((c, i) => (
              <th
                key={c.label}
                scope="col"
                className={cn(
                  "pb-2 pl-4 font-semibold whitespace-nowrap first:pl-0",
                  side(i),
                  middle(i),
                )}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, r) => (
            <tr key={r} className="border-b border-border align-top">
              {row.cells.map((text, i) => (
                <td
                  key={i}
                  className={cn(
                    pad,
                    side(i),
                    middle(i),
                    table.columns[i]?.numeric && "tabular-nums",
                    // A figure stays on one line; a long name of a tax may take two.
                    /\d$/.test(text) && i > 0 && "whitespace-nowrap",
                  )}
                >
                  {text}
                  {i === 0 && row.note ? (
                    <span className="block text-sm whitespace-pre-line text-muted">{row.note}</span>
                  ) : null}
                  {i === 0 && between(row.cells).length > 0 ? (
                    <span className="block text-sm text-muted sm:hidden">
                      {between(row.cells).join(", ")}
                    </span>
                  ) : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {table.foot ? (
          <tfoot>
            <tr className="font-semibold">
              {table.foot.map((text, i) => (
                <td key={i} className={cn(pad, side(i), middle(i), "tabular-nums")}>
                  {text}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}
