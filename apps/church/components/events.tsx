import { todayIso } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { TABLE_HEAD } from "@corex/ui/components/table";
import { TabLinks } from "@corex/ui/components/tab-links";
import { cn } from "@corex/ui/lib/utils";
import { CalendarDays, ChevronLeft, ChevronRight, List, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { saveEvent } from "@/app/(app)/events/actions";
import { BranchField } from "@/components/branch-field";
import { EventFields } from "@/components/event-fields";
import { EventPanel } from "@/components/event-panel";
import { FormDialog } from "@/components/form-dialog";
import { getBranches } from "@/lib/branches";
import { hour, shortDay } from "@/lib/door";
import { eventCount, type EventRow, monthWeeks, weekdayName, weeklyDays } from "@/lib/events";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { monthTitle, moveMonth } from "@/lib/spending";
import { plusDays } from "@/lib/souls";

type Item = {
  key: string;
  date: string;
  time: string;
  name: string;
  /** Under the name: the day, the hour and the place. */
  detail: string;
  end: string;
  href?: string;
  cancelled?: boolean;
};

/** What is coming, with one event open beside the list. */
export async function Events({
  open,
  show,
  month: wanted,
  answer,
  page,
}: {
  open?: string;
  show?: string;
  month?: string;
  answer?: string;
  page?: string;
}) {
  const session = await requireRoles(OFFICE);
  const { supabase } = session;
  const [settings, branches] = await Promise.all([getSettings(), getBranches()]);
  const today = todayIso(settings.timezone);
  const branch = branches.current?.id;
  const past = !open && show === "past";
  const byMonth = !open && (show === "month" || wanted !== undefined);
  const month = wanted && /^20\d\d-(0[1-9]|1[0-2])$/.test(wanted) ? wanted : today.slice(0, 7);
  const weeks = byMonth ? monthWeeks(month) : [];
  const from = byMonth ? (weeks[0]?.[0] ?? today) : past ? plusDays(today, -400) : today;
  const until = byMonth
    ? (weeks.at(-1)?.at(-1) ?? today)
    : past
      ? plusDays(today, -1)
      : plusDays(today, 400);
  const inBranch = <Q extends { eq: (column: "branch_id", value: string) => Q }>(query: Q) =>
    branch ? query.eq("branch_id", branch) : query;
  const [list, chosen, times, services, departments] = await Promise.all([
    selectAll((start, end) =>
      inBranch(supabase.rpc("event_list", { p_from: from, p_until: until }))
        .order("event_date", { ascending: !past })
        .order("starts_at")
        .order("id")
        .range(start, end),
    ).then((r) => r as EventRow[]),
    open
      ? supabase
          .rpc("event_list", {
            p_from: null as unknown as string,
            p_until: null as unknown as string,
            p_id: open,
          })
          .then(rows)
          .then((r) => (r[0] ?? null) as EventRow | null)
      : null,
    inBranch(
      supabase
        .from("service_times")
        .select("id, branch_id, name, weekday, starts_at")
        .eq("active", true)
        .order("starts_at")
        .order("id"),
    ).then(rows),
    // Services held once, and those of every week that will not be held.
    inBranch(
      supabase
        .from("services")
        .select("id, branch_id, service_time_id, name, service_date, starts_at, cancelled")
        .gte("service_date", byMonth ? from : today)
        .lte("service_date", until)
        .or("service_time_id.is.null,cancelled.eq.true"),
    )
      .order("service_date")
      .order("id")
      .limit(200)
      .then(rows),
    inBranch(
      supabase
        .from("departments")
        .select("id, name, branch_id")
        .eq("active", true)
        .order("name")
        .order("id"),
    ).then(rows),
  ]);
  if (open && !chosen) notFound();
  const branchName = (id: string) =>
    branches.several && !branch ? branches.all.find((b) => b.id === id)?.name : undefined;
  const detail = (day: string, time: string, id: string, place?: string | null) =>
    [weekdayName(day), hour(time), place, branchName(id)].filter(Boolean).join(", ");
  const off = new Set(
    services.filter((v) => v.cancelled).map((v) => `${v.service_time_id} ${v.service_date}`),
  );
  const weekly: Item[] = past
    ? []
    : times.flatMap((t) => {
        const days = weeklyDays(
          t.weekday,
          byMonth ? from : today,
          byMonth ? until : plusDays(today, 27),
        ).filter((day) => !off.has(`${t.id} ${day}`));
        return (byMonth ? days : days.slice(0, 1)).map((day) => ({
          key: `${t.id} ${day}`,
          date: day,
          time: t.starts_at,
          name: t.name,
          detail: detail(day, t.starts_at, t.branch_id),
          end: "Every week",
        }));
      });
  const once: Item[] = past
    ? []
    : services
        .filter((v) => !v.cancelled)
        .map((v) => ({
          key: v.id,
          date: v.service_date,
          time: v.starts_at,
          name: v.name,
          detail: detail(v.service_date, v.starts_at, v.branch_id),
          end: "Service",
          href: `/attendance/${v.id}`,
        }));
  const items = [
    ...list.map((e) => ({
      key: e.id,
      date: e.event_date,
      time: e.starts_at,
      name: e.name,
      detail: detail(e.event_date, e.starts_at, e.branch_id, e.place),
      end: eventCount(e),
      href: `/events/${e.id}`,
      cancelled: e.cancelled,
    })),
    ...weekly,
    ...once,
  ].toSorted(
    (a, b) =>
      (past ? -1 : 1) * (a.date.localeCompare(b.date) || a.time.localeCompare(b.time)) ||
      a.key.localeCompare(b.key),
  );
  // With nothing chosen, a computer shows the next event.
  const shown = chosen ?? (byMonth || past ? null : (list.find((e) => !e.cancelled) ?? null));
  return (
    <>
      <div className={chosen ? "max-lg:hidden" : undefined}>
        <PageHeader
          title="Events"
          description={byMonth ? monthTitle(month) : "What is coming, and who will come."}
          actions={
            <>
              <Link
                href={byMonth ? "/events" : "/events?show=month"}
                className={buttonVariants({ variant: "secondary" })}
              >
                {byMonth ? <List aria-hidden="true" /> : <CalendarDays aria-hidden="true" />}
                {byMonth ? "List" : "Month view"}
              </Link>
              <FormDialog
                trigger={
                  <>
                    <Plus aria-hidden="true" />
                    Add an event
                  </>
                }
                variant="accent"
                title="Add an event"
                description="Services of every week are set under Attendance."
                action={saveEvent}
              >
                <EventFields id={randomUUID()} today={today} departments={departments} />
                <BranchField branches={branches} />
              </FormDialog>
            </>
          }
        />
        {byMonth ? null : (
          <TabLinks
            label="Events"
            className="mb-6"
            tabs={[
              { href: "/events", label: "Coming", active: !past },
              { href: "/events?show=past", label: "Past", active: past },
            ]}
          />
        )}
      </div>
      {byMonth ? (
        <Month month={month} weeks={weeks} items={items} today={today} />
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className={chosen ? "max-lg:hidden" : undefined}>
            {items.length === 0 ? (
              <EmptyState
                icon={<CalendarDays />}
                title={past ? "Nothing yet" : "Nothing is planned"}
                description={
                  past
                    ? "Events stay here once their day has passed."
                    : "Add an event, or set the services of every week under Attendance."
                }
              />
            ) : (
              <ul className="flex flex-col gap-3">
                {items.map((i) => (
                  <Row
                    key={i.key}
                    item={i}
                    active={i.key === chosen?.id}
                    beside={i.key === shown?.id}
                  />
                ))}
              </ul>
            )}
          </div>
          {shown ? (
            <div className={chosen ? "min-w-0" : "min-w-0 max-lg:hidden"}>
              <EventPanel
                event={shown}
                supabase={supabase}
                today={today}
                departments={departments.filter((d) => d.branch_id === shown.branch_id)}
                branch={branchName(shown.branch_id)}
                answer={answer === "no" ? "no" : "yes"}
                page={page}
              />
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}

function Row({
  item: i,
  active = false,
  beside = false,
}: {
  item: Item;
  /** The event of this page. */
  active?: boolean;
  /** Shown beside the list, which only a computer does. */
  beside?: boolean;
}) {
  const [day, monthName] = shortDay(i.date).split(" ");
  const body = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "flex size-14 shrink-0 flex-col items-center justify-center rounded-lg text-xs font-bold",
          "bg-tint text-primary-dark",
          beside && "lg:bg-primary lg:text-white",
        )}
      >
        <span className="text-xl leading-tight">{day}</span>
        {monthName}
      </span>
      <span className="min-w-0 flex-1 basis-40">
        <span className={cn("block font-bold break-words", i.cancelled && "line-through")}>
          {i.name}
        </span>
        <span className="block text-[15px] text-ink-soft">
          <span className="sr-only">{shortDay(i.date)}, </span>
          {i.detail}
        </span>
      </span>
      <span className="text-sm font-semibold text-ink-soft">{i.end}</span>
    </>
  );
  const box = cn(
    "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-background p-4",
    beside && "lg:border-primary lg:ring-1 lg:ring-primary",
  );
  return (
    <li>
      {i.href ? (
        <Link
          href={i.href}
          scroll={false}
          aria-current={active ? "true" : undefined}
          className={cn(box, "transition-colors hover:border-primary")}
        >
          {body}
        </Link>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  );
}

/** A calendar on a computer; on a phone the same days as a list. */
function Month({
  month,
  weeks,
  items,
  today,
}: {
  month: string;
  weeks: string[][];
  items: Item[];
  today: string;
}) {
  const inMonth = items.filter((i) => i.date.startsWith(month));
  const step = (by: number) => (
    <Link
      href={`/events?month=${moveMonth(month, by)}`}
      scroll={false}
      className={buttonVariants({ variant: "secondary" })}
    >
      {by < 0 ? <ChevronLeft aria-hidden="true" /> : null}
      {by < 0 ? "Earlier" : "Later"}
      {by > 0 ? <ChevronRight aria-hidden="true" /> : null}
    </Link>
  );
  return (
    <>
      <div className="mb-4 flex justify-between gap-2">
        {step(-1)}
        {step(1)}
      </div>
      <div className="md:hidden">
        {inMonth.length === 0 ? (
          <EmptyState
            icon={<CalendarDays />}
            title="Nothing this month"
            description="Look at another month, or add an event."
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {inMonth.map((i) => (
              <Row key={i.key} item={i} />
            ))}
          </ul>
        )}
      </div>
      <div className="overflow-hidden rounded-xl border border-primary-dark bg-background max-md:hidden">
        <table className="w-full table-fixed">
          <caption className="sr-only">{monthTitle(month)}</caption>
          <thead>
            <tr className={TABLE_HEAD}>
              {weeks[0]?.map((day) => (
                <th key={day} scope="col" className="p-2 text-left text-sm font-bold">
                  {weekdayName(day).slice(0, 3)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0]} className="border-b border-border-subtle last:border-b-0">
                {week.map((day) => (
                  <td key={day} className="h-28 p-2 align-top">
                    <span
                      aria-current={day === today ? "date" : undefined}
                      className={cn(
                        "inline-flex size-8 items-center justify-center rounded-full text-[15px] font-semibold",
                        day === today
                          ? "bg-primary text-white"
                          : day.startsWith(month)
                            ? ""
                            : "text-muted",
                      )}
                    >
                      {Number(day.slice(8))}
                    </span>
                    <ul className="mt-1 flex flex-col gap-1">
                      {items
                        .filter((i) => i.date === day)
                        .map((i) => {
                          const words = (
                            <>
                              {i.name}
                              <span className="font-normal">, {hour(i.time)}</span>
                            </>
                          );
                          return (
                            <li key={i.key}>
                              {i.href ? (
                                <Link
                                  href={i.href}
                                  className={cn(
                                    "flex min-h-11 items-center rounded-md bg-tint px-2 py-1 text-[13px] leading-snug font-semibold break-words text-primary-dark hover:underline",
                                    i.cancelled && "line-through",
                                  )}
                                >
                                  <span className="min-w-0">{words}</span>
                                </Link>
                              ) : (
                                <span className="block rounded-md bg-surface-muted px-2 py-1 text-[13px] leading-snug font-semibold break-words text-ink-soft">
                                  {words}
                                </span>
                              )}
                            </li>
                          );
                        })}
                    </ul>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
