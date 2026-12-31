import { isUuid } from "@corex/product/ids";
import { notFound } from "next/navigation";
import { getShow } from "@/lib/business";
import { groupFrom, loadKeptLines, requireKept } from "@/lib/kept";
import { reportFile } from "@/lib/report/load";
import { type Column, fileName, money, type Sheet } from "@/lib/report/sheet";
import { words } from "@/words";

const W = words.kept;

/** The list of one month for the tax office, as an Excel file (FIN-99). */
export async function GET(request: Request, { params }: { params: Promise<{ tax: string }> }) {
  const { supabase } = await requireKept();
  const { tax } = await params;
  const query = new URL(request.url).searchParams;
  const group = isUuid(tax)
    ? groupFrom(tax, { month: query.get("month"), currency: query.get("currency") })
    : null;
  const lines = group ? await loadKeptLines(supabase, group) : [];
  const [first] = lines;
  if (!group || !first) notFound();
  const show = await getShow();
  const { currency, month } = group;
  const columns: Column[] = [
    { label: W.supplier, kind: "text" },
    { label: W.taxNumber, kind: "text" },
    { label: W.bill, kind: "text" },
    { label: W.day, kind: "text" },
    { label: W.counted, kind: "money" },
    { label: W.percent, kind: "text" },
    { label: W.kept, kind: "money" },
  ];
  const sum = (of: "on_minor" | "amount_minor") => lines.reduce((s, l) => s + l[of], 0);
  const sheet: Sheet = {
    slug: fileName(first.name),
    title: W.list(first.name, show.month(month)),
    when: show.month(month),
    how: [first.authority, currency].filter(Boolean).join(", "),
    currency,
    columns,
    rows: lines.map((l) => ({
      look: "line",
      cells: [
        l.supplier,
        l.number ?? "",
        l.bill,
        show.day(l.kept_on),
        money(l.on_minor, currency),
        `${show.figure(l.percent)}%`,
        money(l.amount_minor, currency),
      ],
    })),
    foot: [
      {
        look: "result",
        cells: [
          W.total,
          null,
          null,
          null,
          money(sum("on_minor"), currency),
          null,
          money(sum("amount_minor"), currency),
        ],
      },
    ],
    list: true,
  };
  return reportFile(supabase, sheet, "xlsx", [month]);
}
