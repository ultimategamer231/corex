import { money } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { CalendarPlus, ChevronLeft, ChevronRight, PartyPopper } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EventBadge } from "@/components/event-look";
import { HallsLegend, HallsList, HallsMonth, HallsWeek } from "@/components/halls-view";
import { Pills } from "@/components/pills";
import { Cell, Head, HotelTable } from "@/components/table";
import { must } from "@/lib/action";
import { addDays, dayRange, isDay, monthYear, rangeWords, weekday } from "@/lib/days";
import { getHallList } from "@/lib/event-data";
import { whenWords } from "@/lib/events";
import { requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { DESK, OWNER } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";

export const metadata: Metadata = { title: "Halls and events" };

const LISTS = {
  next: "Next events",
  past: "Past",
  cancelled: "Cancelled",
} as const;
type List = keyof typeof LISTS;
type Params = { from?: string; view?: string; show?: string; page?: string };

/** The Monday on or before a day. */
const monday = (day: string) => addDays(day, -((weekday(day) + 6) % 7));

export default async function HallsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, member } = await requireRoles(DESK);
  await requireFeature("halls");
  const params = await searchParams;
  must(await supabase.rpc("catch_up"));
  const today = await getToday();
  const month = params.view === "month";
  const at = isDay(params.from) ? params.from : today;
  const first = month ? `${at.slice(0, 7)}-01` : monday(at);
  const nextMonth = `${addDays(first, 32).slice(0, 7)}-01`;
  const start = monday(first);
  const end = month ? addDays(monday(addDays(nextMonth, -1)), 7) : addDays(start, 7);
  const days = dayRange(start, Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000));
  const show: List = params.show && params.show in LISTS ? (params.show as List) : "next";
  const page = pageFrom(params.page);
  const lists = supabase.from("event_list").select("*", { count: "exact" });
  const [{ halls }, { timezone, baseCurrency }, events, result] = await Promise.all([
    getHallList(),
    getSettings(),
    selectAll((from, to) =>
      supabase
        .from("event_list")
        .select("*")
        .neq("state", "cancelled")
        .lt("setup_from", `${addDays(end, 1)}T00:00:00Z`)
        .gt("clear_until", `${addDays(start, -1)}T00:00:00Z`)
        .order("setup_from")
        .order("id")
        .range(from, to),
    ),
    (show === "next"
      ? lists.in("state", ["booked", "waiting", "now"]).order("starts_at")
      : lists.eq("state", show === "past" ? "over" : show).order("starts_at", { ascending: false })
    )
      .order("id")
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
  ]);
  const list = rows(result);
  // A hall that left the list is still shown on the days it has events.
  const shown = [
    ...halls,
    ...events
      .filter(
        (e, i) =>
          !halls.some((h) => h.id === e.hall_id) &&
          events.findIndex((x) => x.hall_id === e.hall_id) === i,
      )
      .map((e) => ({
        id: e.hall_id ?? "",
        name: e.hall_name ?? "",
        people: e.people ?? 0,
        hour_minor: null,
        day_minor: null,
        setup_minor: 0,
      })),
  ];
  const link = (change: Params) =>
    `/halls?${new URLSearchParams(
      Object.entries({ ...params, page: "", ...change }).filter(([, v]) => v) as [string, string][],
    ).toString()}`;
  const icon = buttonVariants({ variant: "secondary", size: "icon" });
  const blocks = events.map((e) => ({
    ...e,
    setup_from: e.setup_from ?? "",
    starts_at: e.starts_at ?? "",
    ends_at: e.ends_at ?? "",
    clear_until: e.clear_until ?? "",
  }));
  const whole = month ? days.filter((d) => d.slice(0, 7) === first.slice(0, 7)) : days;
  const newEvent = (
    <Link href="/halls/new" className={buttonVariants({ variant: "accent" })}>
      <CalendarPlus aria-hidden="true" />
      New event
    </Link>
  );
  if (shown.length === 0)
    return (
      <>
        <PageHeader title="Halls and events" description="Weddings, meetings and birthdays" />
        <EmptyState
          icon={<PartyPopper />}
          title="No halls yet"
          description={
            memberHas(member, OWNER)
              ? "Add your halls with their prices first, and packages like a buffet or a sound system."
              : "The Owner adds the halls and their prices first."
          }
          action={
            memberHas(member, OWNER) ? (
              <Link href="/prices#halls" className={buttonVariants({ variant: "accent" })}>
                Add a hall
              </Link>
            ) : undefined
          }
        />
      </>
    );
  return (
    <>
      <PageHeader
        title="Halls and events"
        description={halls.length === 1 ? "1 hall" : `${halls.length} halls`}
        actions={newEvent}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Link
            href={link({ from: month ? addDays(first, -1) : addDays(start, -7) })}
            aria-label={month ? "Month before" : "Week before"}
            className={icon}
          >
            <ChevronLeft aria-hidden="true" />
          </Link>
          <Link href={link({ from: "" })} className={buttonVariants({ variant: "secondary" })}>
            {month ? "This month" : "This week"}
          </Link>
          <Link
            href={link({ from: month ? nextMonth : addDays(start, 7) })}
            aria-label={month ? "Month after" : "Week after"}
            className={icon}
          >
            <ChevronRight aria-hidden="true" />
          </Link>
        </div>
        <h2 className="mr-auto text-lg font-bold">
          {month ? monthYear(first) : rangeWords(start, addDays(end, -1))}
        </h2>
        <Pills
          label="Length"
          items={[
            { href: link({ view: "" }), label: "Week", active: !month },
            { href: link({ view: "month" }), label: "Month", active: month },
          ]}
        />
      </div>
      <div className="hidden lg:block">
        {month ? (
          <HallsMonth
            events={blocks}
            days={days}
            month={first.slice(0, 7)}
            today={today}
            timezone={timezone}
          />
        ) : (
          <HallsWeek
            halls={shown}
            events={blocks}
            days={days}
            today={today}
            timezone={timezone}
            currency={baseCurrency}
          />
        )}
      </div>
      <div className="lg:hidden">
        <HallsList events={blocks} days={whole} today={today} timezone={timezone} />
      </div>
      <HallsLegend />
      <div className="mt-8 mb-4">
        <Pills
          label="Show"
          items={(Object.keys(LISTS) as List[]).map((key) => ({
            href: link({ show: key }),
            label: LISTS[key],
            active: key === show,
          }))}
        />
      </div>
      {list.length === 0 ? (
        <EmptyState
          icon={<PartyPopper />}
          title="No events here"
          description={
            show === "next"
              ? "An event appears here as soon as it is booked."
              : "Events appear here when they are over or cancelled."
          }
        />
      ) : (
        <>
          <HotelTable label={LISTS[show]} className="hidden md:block">
            <Head
              columns={[
                "Event",
                "When",
                "Hall",
                { label: "Guests", right: true },
                { label: "Price", right: true },
                { label: "Paid", right: true },
                "State",
              ]}
            />
            <tbody>
              {list.map((e) => (
                <tr key={e.id}>
                  <Cell>
                    <Link
                      href={`/halls/${e.id}`}
                      className="inline-flex min-h-11 items-center py-2 font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {e.name}
                    </Link>
                  </Cell>
                  <Cell>{whenWords(e.starts_at ?? "", e.ends_at ?? "", timezone, today)}</Cell>
                  <Cell>{e.hall_name}</Cell>
                  <Cell right>{e.people}</Cell>
                  <Cell right className="font-semibold">
                    {money(e.total_minor, e.currency ?? baseCurrency)}
                  </Cell>
                  <Cell right>
                    {e.company_id ? "-" : money(e.paid_minor, e.currency ?? baseCurrency)}
                  </Cell>
                  <Cell>
                    <EventBadge event={e} today={today} />
                  </Cell>
                </tr>
              ))}
            </tbody>
          </HotelTable>
          <CardList label={LISTS[show]}>
            {list.map((e) => (
              <CardListItem
                key={e.id}
                title={
                  <Link
                    href={`/halls/${e.id}`}
                    className="inline-flex min-h-11 items-center font-semibold text-primary"
                  >
                    {e.name}
                  </Link>
                }
                badge={<EventBadge event={e} today={today} />}
              >
                <span>{whenWords(e.starts_at ?? "", e.ends_at ?? "", timezone, today)}</span>
                <span>
                  {e.hall_name}, {e.people} people
                </span>
                <span>{money(e.total_minor, e.currency ?? baseCurrency)}</span>
              </CardListItem>
            ))}
          </CardList>
          <Pagination
            page={page}
            total={result.count ?? 0}
            hrefFor={(p) => link({ page: String(p) })}
            className="mt-5"
          />
        </>
      )}
    </>
  );
}
