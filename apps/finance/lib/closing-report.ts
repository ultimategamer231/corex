// The figures that were kept when a month closed, as a report for the screen, the PDF and Excel. They come
// from what was kept, never from the books of today, so they say the same for ever (FIN-32, FIN-35).
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { words } from "@/words";
import { type Check, checkOf, type Kept, type KeptAccount, momentText } from "./closing";
import { type Column, money, type Row, type Sheet, type Value } from "./report/sheet";
import { monthEnd } from "./report/period";
import type { Show } from "./show";
import type { FinanceDb } from "./supabase";

const W = words.closing;
const R = words.reports;

type Exception = {
  what: string;
  id: string | null;
  name: string | null;
  about: unknown;
  reason: string | null;
};

/** The rows of a kept report, beside the one before when there is one. */
export function keptRows(
  now: Kept,
  before: Kept | null,
  { month, day, kind = "" }: { month: string; day: string; kind?: string },
): Row[] {
  const say = kind === "ngo" ? R.ngo : R;
  const list: Row[] = [];
  const cells = (label: string, a: number, b: number): Value[] => [
    label,
    money(a),
    ...(before ? [money(b), money(a - b)] : []),
  ];
  const row = (look: Row["look"], label: string, a: number, b: number): Row => ({
    look,
    cells: cells(label, a, b),
  });
  const head = (label: string): Row => ({ look: "head", cells: [label] });
  /** Every account that is in one of the two, in the order of the chart. */
  const accounts = [
    ...new Map([...(before?.accounts ?? []), ...now.accounts].map((a) => [a.id, a])).values(),
  ].sort((a, b) => a.code.localeCompare(b.code));
  const figure = (from: Kept | null, id: string, key: "moved" | "balance") =>
    from?.accounts.find((a) => a.id === id)?.[key] ?? 0;
  const part = (
    label: string,
    key: "moved" | "balance",
    sign: 1 | -1,
    fits: (a: KeptAccount) => boolean,
  ): [number, number] => {
    const own = accounts
      .filter(fits)
      .map((a) => ({
        name: a.name,
        now: sign * figure(now, a.id, key),
        before: sign * figure(before, a.id, key),
      }))
      .filter((a) => a.now !== 0 || a.before !== 0);
    if (own.length > 0)
      list.push(head(label), ...own.map((a) => row("line", a.name, a.now, a.before)));
    return [own.reduce((s, a) => s + a.now, 0), own.reduce((s, a) => s + a.before, 0)];
  };
  const earned = part(W.inMonth(month), "moved", -1, (a) => a.type === "income");
  if (earned[0] || earned[1]) list.push(row("sum", W.earned, ...earned));
  const spent = part(R.costs, "moved", 1, (a) => a.type === "cost");
  if (spent[0] || spent[1]) list.push(row("sum", W.spent, ...spent));
  const left: [number, number] = [earned[0] - spent[0], earned[1] - spent[1]];
  list.push(row("result", left[0] < 0 ? say.theLoss : say.theProfit, ...left));

  const has = part(W.onDay(day), "balance", 1, (a) => a.type === "asset");
  list.push(row("result", R.hasAll, ...has));
  const owes = part(R.owesAll, "balance", -1, (a) => a.type === "liability");
  if (owes[0] || owes[1]) list.push(row("sum", R.owesAll, ...owes));
  const owner = part(say.owner, "balance", -1, (a) => a.type === "equity");
  if (!owner[0] && !owner[1]) list.push(head(say.owner));
  const year = [now, before].map((from) =>
    accounts
      .filter((a) => a.type === "income" || a.type === "cost")
      .reduce((s, a) => s - figure(from, a.id, "balance"), 0),
  ) as [number, number];
  list.push(row("line", kind === "ngo" ? W.yearLeft : W.yearProfit, ...year));
  list.push(row("result", say.bothAll, owes[0] + owner[0] + year[0], owes[1] + owner[1] + year[1]));
  return list;
}

export async function keptReport(
  db: FinanceDb,
  month: string,
  id: string,
  show: Show,
  kind: string,
) {
  if (!isUuid(id)) return null;
  const report = await db
    .from("month_reports")
    .select("id, version, cause, figures, print, entries, exceptions, entry_id, made_name, made_at")
    .eq("id", id)
    .eq("month", month)
    .maybeSingle()
    .then(rows);
  if (!report) return null;
  const before =
    report.version > 1
      ? await db
          .from("month_reports")
          .select("version, figures")
          .eq("month", month)
          .eq("version", report.version - 1)
          .maybeSingle()
          .then(rows)
      : null;
  const figures = report.figures as unknown as Kept;
  const last = monthEnd(month);
  const day = show.day(last);
  const exceptions: (Check & { reason: string | null })[] = await Promise.all(
    (report.exceptions as unknown as Exception[]).map(async (e) => ({
      ...(await checkOf({ ...e, state: "open" }, month, show)),
      reason: e.reason,
    })),
  );
  const moment = await momentText(report.made_at, show);
  const columns: Column[] = [
    { label: W.account, kind: "text" },
    { label: W.figure, kind: "money" },
    ...(before
      ? ([
          { label: W.was(before.version), kind: "money", wide: true },
          { label: W.difference, kind: "money" },
        ] as Column[])
      : []),
  ];
  const sheet: Sheet = {
    slug: `${W.keptSlug}-${report.version}`,
    title: W.keptTitle(show.month(month)),
    when: `${R.between(show.day(month), day)}, ${W.keptNumber(report.version)}`,
    how: R.inCurrency(figures.currency),
    currency: figures.currency,
    columns,
    rows: keptRows(figures, (before?.figures ?? null) as unknown as Kept | null, {
      month: show.month(month),
      day,
      kind,
    }),
    foot: [],
    list: false,
    note: [
      report.made_name ? W.keptBy(report.made_name, moment) : W.keptByItself(moment),
      W.entriesIn(show.count(report.entries)),
      ...(exceptions.length > 0
        ? [
            W.exceptionsNote,
            exceptions
              .map((e) => `${e.title}: ${e.about}${e.reason ? ` (${e.reason})` : ""}`)
              .join("; ") + ".",
          ]
        : []),
      W.print(report.print.slice(0, 16)),
    ].join(" "),
  };
  return {
    sheet,
    version: report.version,
    cause: report.cause as keyof typeof W.causes,
    entry: report.entry_id,
    exceptions,
    day: last,
  };
}
