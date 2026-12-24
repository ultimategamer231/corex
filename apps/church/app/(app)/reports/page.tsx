import { ReportView } from "@corex/product/components/report-view";
import { date, todayIso } from "@corex/product/format";
import { selectAll } from "@corex/product/queries";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { Card } from "@corex/ui/components/card";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { TabLinks } from "@corex/ui/components/tab-links";
import { cn } from "@corex/ui/lib/utils";
import {
  CalendarCheck,
  FileDown,
  FileText,
  Files,
  GitCompareArrows,
  HandCoins,
  Scale,
  Sprout,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { z } from "zod";
import { StatementPaper } from "@/components/statement-paper";
import { getBranches } from "@/lib/branches";
import { demoInstance } from "@/lib/demo";
import { getSettings, letterhead } from "@/lib/org";
import { reportAccess } from "@/lib/report-access";
import {
  buildReport,
  PARTS,
  readReportRequest,
  type ReportKind,
  type ReportParams,
  reportQuery,
  REPORTS,
  reportsFor,
  usesDates,
} from "@/lib/reports";
import type { Pledge } from "@/lib/spending";
import { gaveElsewhere, memberStatement, periodStatements } from "@/lib/statement-data";
import { amountsOf, notesFor, periodWords } from "@/lib/statements";

export const metadata: Metadata = { title: "Reports" };

const ICON: Record<ReportKind, React.ReactNode> = {
  statements: <FileText />,
  giving: <HandCoins />,
  money: <Scale />,
  attendance: <CalendarCheck />,
  membership: <Users />,
  souls: <Sprout />,
  branches: <GitCompareArrows />,
};
/** Longer lists are for the PDF and Excel. */
const ON_SCREEN = 100;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<ReportParams & { member?: string; page?: string }>;
}) {
  const access = await reportAccess();
  const [params, settings, branches] = await Promise.all([
    searchParams,
    getSettings(),
    getBranches(),
  ]);
  const today = todayIso(settings.timezone);
  const request = readReportRequest(params, access, today);
  if (!request) notFound();
  const { kind, part, period } = request;
  const context = { db: access.supabase, branches, today };
  const query = reportQuery(request);
  const withDates = (more: Partial<typeof request>) => reportQuery({ ...request, ...more });
  const parts = kind in PARTS ? PARTS[kind as keyof typeof PARTS] : null;
  const member = kind === "statements" ? params.member : undefined;
  if (member && !z.uuid().safeParse(member).success) notFound();
  return (
    <>
      <PageHeader title="Reports" description="Every report downloads as PDF or Excel" />
      <div className="grid items-start gap-5 lg:grid-cols-[17.5rem_minmax(0,1fr)] xl:grid-cols-[21rem_minmax(0,1fr)]">
        <nav aria-label="Reports" className="max-lg:-mx-4 max-lg:overflow-x-auto max-lg:px-4">
          <ul className="flex gap-2 lg:flex-col">
            {reportsFor(access).map((k) => (
              <li key={k} className="max-lg:shrink-0">
                <Link
                  href={`/reports?${withDates({ kind: k, part: "" })}`}
                  aria-current={k === kind ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-xl border px-4 py-2.5 lg:py-3.5 [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-primary",
                    k === kind
                      ? "border-primary bg-tint"
                      : "border-border bg-background hover:border-border-strong",
                  )}
                >
                  {ICON[k]}
                  <span>
                    <span className="block font-semibold whitespace-nowrap">
                      {REPORTS[k].label}
                    </span>
                    <span className="hidden text-sm text-ink-soft lg:block">
                      {REPORTS[k].detail}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex min-w-0 flex-col gap-4">
          {parts ? (
            <TabLinks
              label={REPORTS[kind].label}
              tabs={Object.entries(parts).map(([value, label]) => ({
                href: `/reports?${withDates({ part: value })}`,
                label,
                active: value === part,
              }))}
            />
          ) : null}
          {usesDates(request) ? (
            <form aria-label="Dates" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="report" value={kind} />
              {part ? <input type="hidden" name="part" value={part} /> : null}
              {member ? <input type="hidden" name="member" value={member} /> : null}
              <div className="flex w-40 flex-col gap-1.5">
                <Label htmlFor="from">From</Label>
                <Input
                  id="from"
                  name="from"
                  type="date"
                  defaultValue={period.from}
                  key={period.from}
                />
              </div>
              <div className="flex w-40 flex-col gap-1.5">
                <Label htmlFor="to">To</Label>
                <Input id="to" name="to" type="date" defaultValue={period.to} key={period.to} />
              </div>
              <Button type="submit" variant="secondary">
                Show
              </Button>
            </form>
          ) : null}
          {member ? (
            <OneStatement
              id={member}
              period={period}
              context={context}
              query={query}
              treasurer={access.treasurer ? access.member.displayName : null}
            />
          ) : kind === "statements" ? (
            <StatementList
              list={await periodStatements(period, context)}
              query={query}
              page={pageFrom(params.page)}
              words={periodWords(period)}
            />
          ) : (
            <Table
              table={await buildReport(request, context)}
              href={`/reports/export?${query}`}
              demo={demoInstance() !== null}
            />
          )}
        </div>
      </div>
    </>
  );
}

function Table({
  table,
  href,
  demo,
}: {
  table: Awaited<ReturnType<typeof buildReport>>;
  href: string;
  demo: boolean;
}) {
  const long = table.rows.length > ON_SCREEN;
  return (
    <Card className="p-5">
      <ReportView
        table={long && !demo ? { ...table, rows: table.rows.slice(0, ON_SCREEN) } : table}
        exportHref={href}
        demo={demo}
      />
      {long && !demo ? (
        <p className="mt-3 text-sm text-muted">
          The first {ON_SCREEN} of {table.rows.length.toLocaleString("en-US")}. The PDF and Excel
          have all of them.
        </p>
      ) : null}
    </Card>
  );
}

function StatementList({
  list,
  query,
  page,
  words,
}: {
  list: Awaited<ReturnType<typeof periodStatements>>;
  query: string;
  page: number;
  words: string;
}) {
  if (list.length === 0)
    return (
      <EmptyState
        icon={<FileText />}
        title="Nothing given with a name in these dates"
        description="Envelopes with a name and checked payments make a statement."
      />
    );
  const start = (page - 1) * PAGE_SIZE;
  return (
    <Card className="p-5">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Giving statements</h2>
          <p className="text-[15px] text-muted">
            {list.length.toLocaleString("en-US")} {list.length === 1 ? "member" : "members"},{" "}
            {words}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/reports/export?${query}&format=xlsx`}
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            Download Excel
          </a>
          <a
            href={`/reports/statements/pdf?${query}`}
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            <Files aria-hidden="true" />
            All members, one PDF
          </a>
        </div>
      </div>
      <ul className="divide-y divide-border-subtle">
        {list.slice(start, start + PAGE_SIZE).map((s) => (
          <li key={s.id}>
            <Link
              href={`/reports?${query}&member=${s.id}`}
              className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 rounded-lg px-1 py-2 hover:bg-surface"
            >
              <span>
                <span className="font-semibold text-primary">{s.name}</span>{" "}
                <span className="text-sm text-ink-soft">{s.number}</span>
              </span>
              <span className="font-semibold tabular-nums">
                {amountsOf(s.total)
                  .filter((a) => a !== "none")
                  .join(" and ") || "nothing left"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Pagination page={page} total={list.length} hrefFor={(p) => `/reports?${query}&page=${p}`} />
    </Card>
  );
}

async function OneStatement({
  id,
  period,
  context,
  query,
  treasurer,
}: {
  id: string;
  period: { from: string; to: string };
  context: Parameters<typeof memberStatement>[2];
  query: string;
  treasurer: string | null;
}) {
  const [statement, pledges, org, elsewhere] = await Promise.all([
    memberStatement(id, period, context),
    selectAll((from, to) =>
      context.db.rpc("pledge_list", { p_member: id }).order("id").range(from, to),
    ).then((r) => r as Pledge[]),
    letterhead(),
    gaveElsewhere(period, context),
  ]);
  if (!statement) notFound();
  return (
    <>
      <div className="flex flex-wrap justify-between gap-2">
        <Link href={`/reports?${query}`} className={buttonVariants({ variant: "secondary" })}>
          All members
        </Link>
        <a
          href={`/reports/statements/pdf?${query}&member=${id}`}
          className={buttonVariants({ variant: "accent" })}
        >
          <FileDown aria-hidden="true" />
          Download this one
        </a>
      </div>
      <StatementPaper
        church={org.orgName}
        address={org.address ?? null}
        period={periodWords(period)}
        statement={statement}
        notes={notesFor(pledges, period, context.today, elsewhere.has(id))}
        treasurer={treasurer}
        made={date(context.today)}
      />
    </>
  );
}
