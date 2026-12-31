import { WriteLink } from "@/components/reads";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { todayIso } from "@corex/product/format";
import { Lock, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardHead } from "@/components/card";
import { Months } from "@/components/closing/months";
import { YearCard } from "@/components/closing/year";
import { PageHeader } from "@/components/page-head";
import { Tabs } from "@/components/tabs";
import { getBusiness, getShow } from "@/lib/business";
import {
  loadClosingWork,
  loadMonths,
  loadYears,
  momentText,
  monthHref,
  monthsOf,
} from "@/lib/closing";
import { countMonths } from "@/lib/costs";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { monthStart } from "@/lib/report/period";
import { MANAGER, READERS } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.closing;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ year?: string; page?: string }> };

export default async function ClosingPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(READERS);
  const [business, show, settings, params, work] = await Promise.all([
    getBusiness(),
    getShow(),
    getSettings(),
    searchParams,
    loadClosingWork(),
  ]);
  const today = todayIso(settings.timezone);
  if (memberHas(member, MANAGER)) await countMonths(supabase, today);
  const years = await loadYears(supabase, business.books_start);
  // Without a choice: the year of the month to close now.
  const wanted = work?.opened?.month ?? work?.next ?? work?.closed_to ?? today;
  const year =
    years.find((y) => y.starts_on.slice(0, 7) === params.year) ??
    years.find((y) => y.starts_on <= wanted && y.ends_on >= wanted) ??
    years[0];
  const months = year ? await loadMonths(supabase, year.starts_on, year.ends_on) : [];
  const own = year
    ? monthsOf(year, months, {
        booksStart: business.books_start,
        today,
        next: work?.next ?? null,
      })
    : [];
  const hrefOf = (y: { starts_on: string }) => `/closing?year=${y.starts_on.slice(0, 7)}`;
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        actions={
          <WriteLink href="/journal/new" className={buttonVariants({ variant: "secondary" })}>
            <Plus className="size-[18px]" aria-hidden="true" />
            {W.hand.new}
          </WriteLink>
        }
      />
      {work && work.changed.length > 0 ? (
        <Alert tone="danger" className="mb-5">
          <p className="font-bold">
            {W.changedTitle(work.changed.map((m) => show.month(m)).join(", "))}
          </p>
          <p>{W.changedAbout}</p>
        </Alert>
      ) : null}
      <div className="flex flex-col gap-5">
        <Card aria-labelledby="next" className="p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <h2 id="next" className="font-display text-[19px] font-bold">
                {work?.opened
                  ? W.openedTitle(show.month(work.opened.month))
                  : work?.next
                    ? W.next(show.month(work.next))
                    : W.nextNone}
              </h2>
              <p className="mt-1 text-muted">
                {work?.opened
                  ? W.openedAbout(await momentText(work.opened.until, show, true))
                  : work?.next
                    ? W.nextAbout
                    : W.nextNoneAbout(show.month(monthStart(today)))}
              </p>
            </div>
            {work?.opened ? (
              <Link
                href={monthHref(work.opened.month)}
                className={buttonVariants({ variant: "accent" })}
              >
                {W.goOpened(show.monthName(work.opened.month))}
              </Link>
            ) : work?.next ? (
              <Link href={monthHref(work.next)} className={buttonVariants({ variant: "accent" })}>
                <Lock className="size-[18px]" aria-hidden="true" />
                {W.goClose(show.monthName(work.next))}
              </Link>
            ) : null}
          </div>
        </Card>
        {year ? (
          <div>
            {years.length > 1 ? (
              <Tabs
                label={W.years}
                tabs={years.slice(0, 8).map((y) => ({ href: hrefOf(y), label: y.name }))}
                here={hrefOf(year)}
              />
            ) : null}
            <div className="flex flex-col gap-5">
              <Card aria-labelledby="months">
                <CardHead id="months" title={W.months}>
                  <p className="text-muted">{W.year(year.name)}</p>
                </CardHead>
                <Months months={own} show={show} />
              </Card>
              <YearCard
                db={supabase}
                year={year}
                years={years}
                months={own}
                today={today}
                owner={member.roles.includes("owner")}
                page={pageFrom(params.page)}
                currency={business.main_currency}
                show={show}
              />
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}
