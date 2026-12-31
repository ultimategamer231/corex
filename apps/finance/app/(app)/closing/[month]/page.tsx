import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Lock, LockOpen } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { askToOpen, closeMonth } from "@/app/(app)/closing/actions";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/card";
import { Checklist } from "@/components/closing/checklist";
import { MonthFigures } from "@/components/closing/figures";
import { KeptList, OpenedList } from "@/components/closing/history";
import { Tick } from "@/components/closing/tick";
import { PageHeader } from "@/components/page-head";
import { State } from "@/components/state";
import { getBusiness, getShow } from "@/lib/business";
import { reportName } from "@/lib/report-request";
import {
  figuresNow,
  type Kept,
  loadChecks,
  loadClosingWork,
  loadMonths,
  loadReportsOf,
  momentText,
  monthFrom,
  monthHref,
  monthsOf,
} from "@/lib/closing";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { monthEnd, monthStart, yearStart } from "@/lib/report/period";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { periodName } from "@/lib/taxes";
import { words } from "@/words";

const W = words.closing;
export const metadata: Metadata = { title: W.title };
type Props = {
  params: Promise<{ month: string }>;
  searchParams: Promise<{ done?: string; page?: string }>;
};

const LINK =
  "inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2";

/** One month: what has to be done and its closing, or what was kept when it closed. */
export default async function MonthPage({ params, searchParams }: Props) {
  const { supabase, member } = await requireRoles(READERS);
  const [{ month: asked }, query, business, show, settings, work] = await Promise.all([
    params,
    searchParams,
    getBusiness(),
    getShow(),
    getSettings(),
    loadClosingWork(),
  ]);
  const month = monthFrom(asked);
  const today = todayIso(settings.timezone);
  if (!month || month > today || monthEnd(month) < business.books_start) notFound();
  const last = monthEnd(month);
  const starts = yearStart(month, business.year_first_month);
  const from = month < business.books_start ? business.books_start : month;
  const [state] = monthsOf({ starts_on: starts }, await loadMonths(supabase, month, month), {
    booksStart: business.books_start,
    today,
    next: work?.next ?? null,
  }).filter((m) => m.month === month);
  const name = show.month(month);
  const short = show.monthName(month);
  const back = {
    href: `/closing?year=${starts.slice(0, 7)}`,
    label: W.title,
  };
  const lookAt = (
    <p className="flex flex-wrap gap-x-5">
      <Link
        href={`/reports/profit?period=own&from=${from}&to=${last}&basis=billed`}
        className={LINK}
      >
        {reportName("profit", business.kind)}
      </Link>
      <Link href={`/reports/balance?day=${last}`} className={LINK}>
        {reportName("balance", business.kind)}
      </Link>
    </p>
  );
  const [reports, openings, requests] = await Promise.all([
    loadReportsOf(supabase, month),
    supabase
      .from("month_openings")
      .select("id, reason, opened_name, opened_at")
      .eq("month", month)
      .order("opened_at", { ascending: false })
      .limit(10)
      .then(rows),
    supabase
      .from("month_requests")
      .select("id, state, reason, asked_name, asked_at, answer, answered_name")
      .eq("month", month)
      .neq("state", "opened")
      .order("asked_at", { ascending: false })
      .limit(10)
      .then(rows),
  ]);
  const history = (
    <>
      <KeptList reports={reports} month={month} page={pageFrom(query.page)} show={show} />
      <OpenedList openings={openings} requests={requests} show={show} />
    </>
  );

  if (state?.state === "closed") {
    const [latest] = reports;
    const kept = latest
      ? ((
          await supabase
            .from("month_reports")
            .select("figures")
            .eq("id", latest.id)
            .single()
            .then(rows)
        ).figures as unknown as Kept)
      : null;
    const owner = member.roles.includes("owner");
    const request = work?.requests.find((r) => r.month === month);
    const year = await supabase
      .from("business_years")
      .select("state")
      .eq("starts_on", starts)
      .maybeSingle()
      .then(rows);
    const canOpen = work?.can_open === month;
    return (
      <>
        <PageHeader
          title={name}
          sign={<State look="done">{W.states.closed}</State>}
          description={W.closedAbout}
          back={back}
          actions={
            !canOpen ? null : owner ? (
              <Link
                href={`${monthHref(month)}/open`}
                className={buttonVariants({ variant: "secondary" })}
              >
                <LockOpen className="size-[18px]" aria-hidden="true" />
                {W.openAgain}
              </Link>
            ) : request ? null : (
              <ConfirmAction
                action={askToOpen}
                fields={{ id: crypto.randomUUID(), month }}
                triggerLabel={W.askOwner}
                triggerSize="md"
                title={W.askTitle(name)}
                description={W.askAbout}
                reasonLabel={W.askReason}
                confirmLabel={W.ask}
                variant="primary"
              />
            )
          }
        />
        <div className="flex max-w-6xl flex-col gap-5">
          {query.done === "closed" ? <Alert tone="success">{W.closed(name)}</Alert> : null}
          {query.done === "declined" ? <Alert tone="success">{W.saidNo}</Alert> : null}
          {work?.changed.includes(month) ? (
            <Alert tone="danger">
              <p className="font-bold">{W.changedTitle(name)}</p>
              <p>{W.changedAbout}</p>
            </Alert>
          ) : null}
          {request ? <Alert tone="info">{W.askedAlready(request.name)}</Alert> : null}
          {canOpen ? null : (
            <p className="text-muted">{year?.state === "closed" ? W.yearClosed : W.onlyLast}</p>
          )}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-5">{history}</div>
            {kept ? (
              <Card aria-labelledby="figures" className="p-4 max-lg:order-first sm:p-6">
                <h2 id="figures" className="mb-1.5 font-display text-[19px] font-bold">
                  {W.reports}
                </h2>
                <MonthFigures figures={kept} show={show} kind={business.kind} />
              </Card>
            ) : null}
          </div>
        </div>
      </>
    );
  }

  const over = last < today;
  const [checks, figures] = await Promise.all([
    loadChecks(supabase, month, show),
    figuresNow(supabase, month),
  ]);
  const closes = over && !checks.some((c) => c.state === "must");
  // Every earlier month that is still open closes with it.
  const first = work?.closed_to ? monthStart(work.closed_to, 1) : monthStart(business.books_start);
  const earlier: string[] = [];
  for (let m = first; m < month; m = monthStart(m, 1)) earlier.push(m);
  const kept = (
    <Card aria-labelledby="figures" className="p-4 sm:p-6">
      <h2 id="figures" className="mb-1.5 font-display text-[19px] font-bold">
        {over ? W.figures : W.figuresNow}
      </h2>
      <MonthFigures figures={figures} show={show} kind={business.kind} />
      {over ? (
        <div className="mt-2 flex flex-col gap-3 border-t border-border pt-3">
          <p className="text-[15px] text-muted">
            {W.keptAbout} {earlier.length > 0 ? W.earlier(monthsText(earlier, show.month)) : null}
          </p>
          <div>
            <p className="text-[15px]">{W.see}</p>
            {lookAt}
          </div>
          {closes ? (
            <>
              <Tick name="looked">{W.looked(short)}</Tick>
              <SubmitButton size="lg" pendingLabel={W.closing} className="w-full">
                <Lock className="size-[18px]" aria-hidden="true" />
                {W.close(short)}
              </SubmitButton>
            </>
          ) : null}
        </div>
      ) : (
        lookAt
      )}
    </Card>
  );
  const both = "grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]";
  return (
    <>
      <PageHeader
        title={over ? W.close(name) : name}
        sign={state?.state === "opened" ? <State look="waits">{W.states.opened}</State> : null}
        description={over ? W.closeAbout(short) : W.notOver(name, show.day(monthStart(month, 1)))}
        back={back}
      />
      <div className="flex max-w-6xl flex-col gap-5">
        {work?.opened?.month === month ? (
          <Alert tone="warning">
            {query.done === "opened" ? `${W.isOpen(name)} ` : null}
            {W.openedAbout(await momentText(work.opened.until, show, true))}
          </Alert>
        ) : null}
        {closes ? (
          <ActionForm
            // Something entered in the meantime: the figures and their number are new.
            key={figures.seen}
            action={closeMonth}
            resetOnSuccess={false}
            aria-label={W.close(name)}
          >
            <input type="hidden" name="month" value={month} />
            <input type="hidden" name="seen" value={figures.seen} />
            <div className={both}>
              <Checklist checks={checks} reasons />
              {kept}
            </div>
          </ActionForm>
        ) : (
          <div className={both}>
            <Checklist checks={checks} reasons={false} />
            {kept}
          </div>
        )}
        {history}
      </div>
    </>
  );
}

/** "September 2026", or "July 2026 to September 2026". */
const monthsText = (months: string[], name: (month: string) => string) =>
  periodName(months[0] ?? "", months.at(-1) ?? "", { month: name });
