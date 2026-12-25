import { todayIso } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import { PageHeader } from "@corex/ui/components/page-header";
import { TABLE_HEAD } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { ChevronLeft, ChevronRight, Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  type CalendarDate,
  type Kind,
  KINDS,
  monthOf,
  monthWeeks,
  moveMonth,
  onDay,
} from "@/lib/calendar";
import { requireEdition } from "@/lib/edition";
import { clock, dayNumber, longDay, monthName, monthTitle, weekdayName } from "@/lib/home";
import { getSettings } from "@/lib/org";
import { listTerms, rows } from "@/lib/queries";
import { CALENDAR_EDITORS } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { DateDialog } from "./date-dialog";

export const metadata: Metadata = { title: "Calendar" };

type Props = { searchParams: Promise<{ month?: string }> };

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const COLOR: Record<string, string> = {
  event: "bg-tint text-primary-dark",
  meeting: "bg-info-subtle text-info",
  exam: "bg-warning-subtle text-warning",
  deadline: "bg-danger-subtle text-danger",
  holiday: "bg-surface-muted text-ink-soft",
};

const color = (d: CalendarDate) => COLOR[d.kind] ?? "bg-tint text-primary-dark";

/** "Monday 14 December 2026 to Friday 18 December 2026, 10:00 am" */
const when = (d: CalendarDate) =>
  `${longDay(d.starts_on)}${d.ends_on > d.starts_on ? ` to ${longDay(d.ends_on)}` : ""}${
    d.starts_at ? `, ${clock(d.starts_at)}` : ""
  }`;

/** The school calendar, the same for everyone (High School). */
export default async function CalendarPage({ searchParams }: Props) {
  requireEdition("highschool");
  const { supabase, member } = await getSession();
  const { timezone } = await getSettings();
  const today = todayIso(timezone);
  const month = monthOf((await searchParams).month, today);
  const weeks = monthWeeks(month);
  const first = weeks[0]?.[0] ?? today;
  const last = weeks[weeks.length - 1]?.[6] ?? today;
  const [dates, terms] = await Promise.all([
    supabase
      .from("calendar_events")
      .select("id, title, kind, starts_on, ends_on, starts_at, note")
      .lte("starts_on", last)
      .gte("ends_on", first)
      .order("starts_on")
      .order("starts_at", { nullsFirst: true })
      .order("id")
      .then(rows),
    listTerms(supabase),
  ]);
  const edits = memberHas(member, CALENDAR_EDITORS);
  const term = terms.find(
    (t) => t.starts_on.slice(0, 7) <= month && t.ends_on.slice(0, 7) >= month,
  );
  const inMonth = dates.filter(
    (d) => d.starts_on < `${moveMonth(month, 1)}-01` && d.ends_on >= `${month}-01`,
  );
  const day = month === today.slice(0, 7) ? today : `${month}-01`;
  const step = (by: number, label: string, icon: React.ReactNode) => (
    <Link
      href={`/calendar?month=${moveMonth(month, by)}`}
      className={buttonVariants({ variant: "secondary" })}
      scroll={false}
    >
      {by < 0 ? icon : null}
      {label}
      {by > 0 ? icon : null}
    </Link>
  );
  return (
    <>
      <PageHeader
        title={monthTitle(month)}
        description={term ? term.name : "Outside the semesters"}
        actions={
          <>
            {step(-1, "Earlier", <ChevronLeft aria-hidden="true" />)}
            {step(1, "Later", <ChevronRight aria-hidden="true" />)}
            {edits ? <DateDialog key={day} day={day} edits /> : null}
          </>
        }
      />

      {/* On narrow screens a list; a month grid needs the width. */}
      <section aria-label="Dates of the month" className="lg:hidden">
        {inMonth.length === 0 ? (
          <p className="rounded-2xl border border-border bg-background p-5 text-muted">
            Nothing in the calendar this month.
          </p>
        ) : (
          <ul className="divide-y divide-border-subtle rounded-2xl border border-border bg-background px-4">
            {inMonth.map((d) => (
              <li key={d.id}>
                <DateDialog
                  date={d}
                  when={when(d)}
                  day={day}
                  edits={edits}
                  className="flex w-full items-center gap-3 py-3 text-left"
                >
                  <span
                    className={cn(
                      "flex size-12 shrink-0 flex-col items-center justify-center rounded-lg leading-none",
                      color(d),
                    )}
                  >
                    <span className="font-display text-lg leading-tight font-bold">
                      {dayNumber(d.starts_on)}
                    </span>
                    <span className="text-xs font-semibold">{monthName(d.starts_on)}</span>
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold text-ink">{d.title}</span>
                    <span className="text-sm text-muted">
                      {KINDS[d.kind as Kind]}, {weekdayName(d.starts_on)}
                      {d.ends_on > d.starts_on
                        ? ` to ${weekdayName(d.ends_on)} ${dayNumber(d.ends_on)}`
                        : ""}
                      {d.starts_at ? `, ${clock(d.starts_at)}` : ""}
                    </span>
                  </span>
                </DateDialog>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="hidden overflow-hidden rounded-2xl border border-primary-dark bg-background lg:block">
        <table className="w-full table-fixed border-collapse">
          <caption className="sr-only">{monthTitle(month)}</caption>
          <thead>
            <tr className={cn(TABLE_HEAD, "text-left text-sm")}>
              {WEEKDAYS.map((w) => (
                <th key={w} scope="col" className="px-3 py-3">
                  {w}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0]} className="border-b border-border-subtle last:border-b-0">
                {week.map((iso) => {
                  const other = !iso.startsWith(month);
                  return (
                    <td key={iso} className="h-28 p-2 align-top">
                      <span
                        aria-current={iso === today ? "date" : undefined}
                        className={cn(
                          "inline-flex size-8 items-center justify-center rounded-full text-[15px] font-semibold",
                          iso === today ? "bg-primary text-white" : other ? "text-muted" : "",
                        )}
                      >
                        {dayNumber(iso)}
                      </span>
                      <span className="mt-1 flex flex-col gap-1">
                        {onDay(dates, iso).map((d) => (
                          <DateDialog
                            key={d.id}
                            date={d}
                            when={when(d)}
                            day={day}
                            edits={edits}
                            className={cn(
                              "min-h-11 w-full rounded-md px-2 py-1 text-left text-[13px] leading-snug font-semibold break-words transition-[filter] duration-150 hover:brightness-95",
                              color(d),
                            )}
                          >
                            {d.title}
                            {d.starts_at ? (
                              <span className="font-normal">, {clock(d.starts_at)}</span>
                            ) : null}
                          </DateDialog>
                        ))}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-4 flex items-start gap-2 text-[15px] text-ink-soft">
        <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        {edits
          ? "Parents, students and staff see the same calendar. Select a date to change it."
          : "Everyone in the school sees the same calendar. Select a date to read more."}
      </p>
    </>
  );
}
