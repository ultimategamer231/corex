import { DEMO_EXPORT_ROWS } from "@corex/product/demo";
import { money } from "@corex/product/format";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { BarSeries, Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import { TabLinks } from "@corex/ui/components/tab-links";
import { cn } from "@corex/ui/lib/utils";
import { ChartColumn, FileSpreadsheet, FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Facts } from "@/components/bits";
import { ReportRows } from "@/components/report-table";
import { must } from "@/lib/action";
import { dayNumber, fullDay, monthYear, shortDay } from "@/lib/days";
import { demoInstance } from "@/lib/demo";
import { getFeatures } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import {
  buildReport,
  gapOf,
  partsOf,
  periodWords,
  readClosedDays,
  readNights,
  readReportRequest,
  type ReportContext,
  type ReportParams,
  reportQuery,
  type ReportRequest,
  REPORTS,
  reportsFor,
  roomBars,
  roomFigures,
  whyOf,
} from "@/lib/reports";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { staffNames } from "@/lib/staff";
import { getToday } from "@/lib/today";

export const metadata: Metadata = { title: "Reports" };

/** What a figure leaves out, under its table. */
const NOTES: Record<string, string> = {
  "rooms.types":
    "Rooms under repair are not counted as rooms that could be sold. Discounts are not taken off here.",
  "rooms.nights":
    "Rooms under repair are not counted as rooms that could be sold. Discounts are not taken off here.",
  "money.days": "Mobile money and bank payments count on the day somebody found them.",
  "money.methods": "Mobile money and bank payments count on the day somebody found them.",
  "money.sold": "What was put on bills on these days. The money may have come earlier or later.",
  "closed.": "Counted minus what should be in the box.",
};

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<ReportParams>;
}) {
  const { supabase } = await requireRoles(OFFICE);
  must(await supabase.rpc("catch_up"));
  const [params, { on }, { timezone, baseCurrency }, today, nameOf] = await Promise.all([
    searchParams,
    getFeatures(),
    getSettings(),
    getToday(),
    staffNames(supabase),
  ]);
  const request = readReportRequest(params, on, today);
  const { kind, part, period } = request;
  const context: ReportContext = { db: supabase, today, timezone, base: baseCurrency, nameOf };
  const table = await buildReport(request, context);
  const href = (more: Partial<ReportRequest>) => `/reports?${reportQuery({ ...request, ...more })}`;
  const parts = partsOf(kind, on);
  const { dates } = REPORTS[kind];
  const tooLong = demoInstance() !== null && table.rows.length > DEMO_EXPORT_ROWS;
  const note = NOTES[`${kind}.${part}`];
  return (
    <>
      <PageHeader
        title="Reports"
        description={dates ? periodWords(period) : `On ${fullDay(today)}`}
        actions={
          tooLong ? (
            <p className="text-sm text-muted">
              Files of the demo have {DEMO_EXPORT_ROWS} lines at most. Choose fewer days.
            </p>
          ) : (
            <>
              <a
                className={buttonVariants({ variant: "secondary" })}
                href={`/reports/export?${reportQuery(request)}&format=pdf`}
              >
                <FileText aria-hidden="true" />
                PDF
              </a>
              <a
                className={buttonVariants({ variant: "secondary" })}
                href={`/reports/export?${reportQuery(request)}&format=xlsx`}
              >
                <FileSpreadsheet aria-hidden="true" />
                Excel
              </a>
            </>
          )
        }
      />
      <TabLinks
        label="Reports"
        className="mb-6"
        tabs={reportsFor(on).map((k) => ({
          href: href({ kind: k, part: "" }),
          label: REPORTS[k].label,
          active: k === kind,
        }))}
      />
      <div className="flex flex-col gap-6">
        {dates ? (
          <form aria-label="Dates" className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="report" value={kind} />
            {part ? <input type="hidden" name="part" value={part} /> : null}
            {(["from", "to"] as const).map((name) => (
              <div key={name} className="flex w-40 flex-col gap-1.5">
                <Label htmlFor={name}>{name === "from" ? "From" : "Until"}</Label>
                <Input
                  id={name}
                  name={name}
                  type="date"
                  defaultValue={period[name]}
                  key={period[name]}
                />
              </div>
            ))}
            <Button type="submit" variant="secondary">
              Show
            </Button>
          </form>
        ) : null}
        {kind === "rooms" ? <RoomsAbove request={request} context={context} /> : null}
        {table.rows.length === 0 ? (
          <>
            <Parts parts={parts} part={part} href={href} />
            <EmptyState
              icon={<ChartColumn />}
              title={kind === "unpaid" ? "Everything is paid" : "Nothing in these days"}
              description={
                kind === "unpaid"
                  ? "A bill comes here when somebody still has to pay."
                  : "Choose other days."
              }
            />
          </>
        ) : (
          <>
            <Parts parts={parts} part={part} href={href} />
            <Panel id="report" title={table.title} caption={table.subtitle}>
              <ReportRows table={table} />
              {note ? <p className="text-sm text-muted">{note}</p> : null}
            </Panel>
          </>
        )}
      </div>
    </>
  );
}

/** The tables of one report, as links: each has its own address and its own files. */
function Parts({
  parts,
  part,
  href,
}: {
  parts: [string, string][];
  part: string;
  href: (more: Partial<ReportRequest>) => string;
}) {
  if (parts.length < 2) return null;
  return (
    <nav aria-label="Tables">
      <ul className="flex flex-wrap gap-2">
        {parts.map(([value, label]) => (
          <li key={value}>
            <Link
              href={href({ part: value })}
              scroll={false}
              aria-current={value === part ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-full border px-4 text-[15px] font-semibold",
                value === part
                  ? "border-primary bg-tint text-primary"
                  : "border-border-strong/40 bg-background text-ink-soft hover:border-border-strong",
              )}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** How full the hotel was, and whether the cash was right. */
async function RoomsAbove({
  request: { period },
  context,
}: {
  request: ReportRequest;
  context: ReportContext;
}) {
  const [nights, days] = await Promise.all([
    readNights(context, period),
    readClosedDays(context, period),
  ]);
  const { base } = context;
  const f = roomFigures(nights);
  const { byMonth, bars, most } = roomBars(nights, period);
  const wrong = days.filter((d) => gapOf(d).usd !== 0 || gapOf(d).lrd !== 0);
  const last = wrong.at(-1);
  const gap = (key: "usd" | "lrd") => {
    const minor = days.reduce((t, d) => t + gapOf(d)[key], 0);
    return (
      <span className={minor < 0 ? "text-danger" : undefined}>
        {money(minor, key === "usd" ? "USD" : "LRD")}
      </span>
    );
  };
  const inDays = days.length === 1 ? "1 day" : `${days.length} days`;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 md:gap-4 xl:grid-cols-4">
        <Stat
          label="Rooms taken"
          value={f.taken}
          detail={`${f.sold.toLocaleString("en-US")} of ${f.could.toLocaleString("en-US")} nights. Hotels say occupancy.`}
        />
        <Stat
          label="Average price of a room"
          value={f.average === null ? "-" : money(f.average, base)}
          detail="For each night sold. Hotels say ADR."
        />
        <Stat
          label="Money per available room"
          value={f.perRoom === null ? "-" : money(f.perRoom, base)}
          detail="Empty rooms count too. Hotels say RevPAR."
        />
        <Stat
          label="Money for rooms"
          value={money(f.minor, base)}
          detail="All nights, before discounts."
        />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <BarSeries
          id="nights"
          title={byMonth ? "Nights sold each month" : "Rooms taken each night"}
          caption={
            byMonth
              ? `Of ${most.toLocaleString("en-US")} at most`
              : `Of ${most} ${most === 1 ? "room" : "rooms"} that could be sold`
          }
          unit={byMonth ? "Nights" : "Rooms"}
          bars={bars.map((b) => ({
            label: byMonth ? monthYear(`${b.key}-01`) : shortDay(b.key),
            tick: byMonth
              ? monthYear(`${b.key}-01`).slice(0, 3)
              : bars.length > 16 && dayNumber(b.key) % 5 !== 0 && dayNumber(b.key) !== 1
                ? ""
                : String(dayNumber(b.key)),
            value: b.sold,
            text: `${b.sold} of ${b.could}`,
          }))}
        />
        <Panel id="gap" title="Cash difference" caption="Counted minus what should be there">
          {days.length === 0 ? (
            <p className="text-[15px] text-ink-soft">No day was closed in this time.</p>
          ) : (
            <Facts
              rows={[
                [`US dollars, ${inDays}`, gap("usd")],
                [`Liberian dollars, ${inDays}`, gap("lrd")],
                [
                  "Days with a difference",
                  last ? `${wrong.length}, last ${shortDay(last.day)}` : "None",
                ],
                ...(last && whyOf(last)
                  ? [["Reason", whyOf(last)] satisfies [string, string]]
                  : []),
              ]}
            />
          )}
        </Panel>
      </div>
    </>
  );
}
