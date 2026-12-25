import { rows, selectAll } from "@corex/product/queries";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { cn } from "@corex/ui/lib/utils";
import { BedDouble, CalendarPlus, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BAR_ICON, BAR_LOOK } from "@/components/bar-look";
import { Pills } from "@/components/pills";
import { must } from "@/lib/action";
import {
  BAR_LABEL,
  type Bar,
  type BarState,
  barsOf,
  type NightRow,
  takenSet,
} from "@/lib/calendar";
import {
  addDays,
  dayName,
  dayNumber,
  dayRange,
  fullDay,
  isDay,
  monthYear,
  nightsBetween,
  rangeWords,
  stayWords,
  weekday,
} from "@/lib/days";
import { DESK } from "@/lib/roles";
import { byNumber } from "@/lib/rooms";
import { requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";
import { BarButton } from "./bar-button";

export const metadata: Metadata = { title: "Calendar" };

type Params = { from?: string; days?: string; type?: string; day?: string };
type Room = { id: string; number: string; type_id: string };
type RoomType = { id: string; name: string };

const LINE = "border-border-strong/40";
const LANE = "grid grid-cols-[116px_minmax(0,1fr)]";
const LEGEND: BarState[] = ["in", "booked", "waiting", "out", "repair", "kept"];

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase } = await requireRoles(DESK);
  const params = await searchParams;
  must(await supabase.rpc("free_holds"));
  const today = await getToday();
  // Two weeks, starting yesterday: who leaves today is still in view.
  const length = params.days === "28" ? 28 : 14;
  const start = isDay(params.from) ? params.from : addDays(today, -1);
  const day = isDay(params.day) ? params.day : today;
  // The phone shows the week of one night, the computer a longer piece.
  const week = addDays(day, -weekday(day));
  const first = start < week ? start : week;
  const last = [addDays(start, length), addDays(week, 7)].sort().at(-1) ?? start;
  const [rooms, types, nights] = await Promise.all([
    supabase.from("rooms").select("id, number, type_id").eq("active", true).then(rows),
    supabase.from("room_types").select("id, name").order("price_minor").order("name").then(rows),
    selectAll((from, to) =>
      supabase
        .from("room_nights")
        .select(
          "room_id, night, kind, booking_room_id, booking_rooms (booking_id, status, guest_name, day_use, bookings (number, hold_until, guests (name, phone)))",
        )
        .gte("night", addDays(first, -1))
        .lte("night", last)
        .order("room_id")
        .order("night")
        .range(from, to),
    ),
  ]);
  const typed = types
    .filter((t) => !params.type || t.id === params.type)
    .map((t) => ({ type: t, rooms: rooms.filter((r) => r.type_id === t.id).sort(byNumber) }))
    .filter((g) => g.rooms.length > 0);
  const link = (change: Params) =>
    `/calendar?${new URLSearchParams(
      Object.entries({ ...params, ...change }).filter(([, v]) => v) as [string, string][],
    ).toString()}`;
  return (
    <>
      <PageHeader
        title="Calendar"
        description="Rooms and who sleeps in them"
        actions={
          <Link href="/bookings/new" className={buttonVariants({ variant: "accent" })}>
            <CalendarPlus aria-hidden="true" />
            New booking
          </Link>
        }
      />
      {rooms.length === 0 ? (
        <EmptyState
          icon={<BedDouble />}
          title="No rooms yet"
          description="The Owner adds the rooms on the page Rooms and prices."
        />
      ) : (
        <>
          <div className="hidden lg:block">
            <Grid
              start={start}
              length={length}
              today={today}
              groups={typed}
              nights={nights}
              link={link}
              toolbar={
                <Pills
                  label="Room type"
                  items={[
                    { href: link({ type: "" }), label: "All types", active: !params.type },
                    ...types
                      .filter((t) => rooms.some((r) => r.type_id === t.id))
                      .map((t) => ({
                        href: link({ type: t.id }),
                        label: t.name,
                        active: params.type === t.id,
                      })),
                  ]}
                />
              }
              keep={params}
            />
          </div>
          <div className="lg:hidden">
            <OneNight
              day={day}
              week={week}
              today={today}
              groups={typed}
              nights={nights}
              roomCount={rooms.length}
              link={link}
            />
          </div>
        </>
      )}
    </>
  );
}

type Group = { type: RoomType; rooms: Room[] };
type View = {
  today: string;
  groups: Group[];
  nights: NightRow[];
  link: (change: Params) => string;
};

function Grid({
  start,
  length,
  today,
  groups,
  nights,
  link,
  toolbar,
  keep,
}: View & { start: string; length: number; toolbar: React.ReactNode; keep: Params }) {
  const days = dayRange(start, length);
  const end = addDays(start, length);
  const taken = takenSet(nights);
  const bars = new Map<string, Bar[]>();
  for (const bar of barsOf(nights)) bars.set(bar.roomId, [...(bars.get(bar.roomId) ?? []), bar]);
  const columns = { gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` };
  const edge = (d: string) =>
    cn(
      "border-r",
      d === days.at(-1) ? "border-r-transparent" : LINE,
      d === today ? "bg-tint/60" : weekday(d) >= 5 && "bg-surface",
    );
  const step = (n: number) => link({ from: addDays(start, n) });
  const icon = buttonVariants({ variant: "secondary", size: "icon" });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Link href={step(-length)} aria-label="Earlier" className={icon}>
            <ChevronLeft aria-hidden="true" />
          </Link>
          <Link href={link({ from: "" })} className={buttonVariants({ variant: "secondary" })}>
            Today
          </Link>
          <Link href={step(length)} aria-label="Later" className={icon}>
            <ChevronRight aria-hidden="true" />
          </Link>
        </div>
        <h2 className="mr-auto text-lg font-bold">{rangeWords(start, addDays(end, -1))}</h2>
        <form className="flex items-center gap-2">
          {keep.type ? <input type="hidden" name="type" value={keep.type} /> : null}
          {keep.days ? <input type="hidden" name="days" value={keep.days} /> : null}
          <Input type="date" name="from" aria-label="Go to a day" defaultValue={start} />
          <Button type="submit" variant="secondary">
            Go
          </Button>
        </form>
        <Pills
          label="Length"
          items={[
            { href: link({ days: "" }), label: "2 weeks", active: length === 14 },
            { href: link({ days: "28" }), label: "4 weeks", active: length === 28 },
          ]}
        />
      </div>
      <div className="mb-4">{toolbar}</div>
      <div
        className={cn("overflow-x-auto rounded-xl border bg-background", LINE)}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be keyboard focusable
        tabIndex={0}
        role="region"
        aria-label="Calendar of rooms"
      >
        <div className={length === 28 ? "min-w-[1520px]" : "min-w-[880px]"}>
          <div className={cn(LANE, "border-b bg-surface-muted", LINE)}>
            <div
              className={cn(
                "flex items-center border-r px-3 text-[13px] font-semibold text-ink-soft",
                LINE,
              )}
            >
              Room
            </div>
            <div className="grid" style={columns}>
              {days.map((d) => (
                <div
                  key={d}
                  aria-current={d === today ? "date" : undefined}
                  className={cn(
                    "flex h-14 flex-col items-center justify-center border-r leading-tight",
                    d === days.at(-1) ? "border-r-transparent" : LINE,
                    d === today
                      ? "bg-primary text-white"
                      : weekday(d) >= 5
                        ? "text-ink"
                        : "text-ink-soft",
                  )}
                >
                  <span className="text-[13px] font-semibold">
                    {d === today ? "Today" : dayName(d)}
                  </span>
                  <span className="font-display text-lg font-bold">{dayNumber(d)}</span>
                </div>
              ))}
            </div>
          </div>
          {groups.map(({ type, rooms }) => (
            <section key={type.id} aria-label={type.name}>
              <div className={cn(LANE, "border-b bg-surface-muted", LINE)}>
                <h3 className={cn("flex h-9 items-center border-r px-3 text-sm font-bold", LINE)}>
                  <span className="truncate">{type.name}</span>
                </h3>
                <div className="grid" style={columns}>
                  {days.map((d) => {
                    const free = rooms.filter((r) => !taken.has(`${r.id} ${d}`)).length;
                    return (
                      <div
                        key={d}
                        className={cn(
                          "flex items-center justify-center border-r text-[13px] font-semibold whitespace-nowrap",
                          d === days.at(-1) ? "border-r-transparent" : LINE,
                          free === 0 ? "text-danger" : "text-ink-soft",
                        )}
                      >
                        {free === 0 ? "Full" : length === 28 ? free : `${free} free`}
                      </div>
                    );
                  })}
                </div>
              </div>
              <ul>
                {rooms.map((room) => (
                  <li key={room.id} className={cn(LANE, "border-b", LINE)}>
                    <Link
                      href={`/bookings/new?room=${room.id}&from=${start > today ? start : today}`}
                      prefetch={false}
                      aria-label={`Book room ${room.number}`}
                      className={cn(
                        "group flex h-12 items-center justify-between gap-1 border-r px-3 text-[15px] font-bold hover:bg-tint",
                        LINE,
                      )}
                    >
                      {room.number}
                      <Plus
                        aria-hidden="true"
                        className="size-4 text-primary opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                      />
                    </Link>
                    <div className="relative">
                      <div className="absolute inset-0 grid" style={columns}>
                        {days.map((d) =>
                          d < today || taken.has(`${room.id} ${d}`) ? (
                            <div key={d} className={edge(d)} />
                          ) : (
                            <Link
                              key={d}
                              href={`/bookings/new?room=${room.id}&from=${d}`}
                              prefetch={false}
                              // The room's own link does the same with the keyboard.
                              tabIndex={-1}
                              aria-hidden="true"
                              className={cn(
                                "group flex items-center justify-center hover:bg-tint",
                                edge(d),
                              )}
                            >
                              <Plus className="size-5 text-primary opacity-0 group-hover:opacity-100" />
                            </Link>
                          ),
                        )}
                      </div>
                      {(bars.get(room.id) ?? []).map((bar) => (
                        <Placed
                          key={bar.key}
                          bar={bar}
                          room={room.number}
                          start={start}
                          length={length}
                        />
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-soft">
        {LEGEND.map((state) => (
          <li key={state} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex h-6 w-8 items-center justify-center rounded-md [&_svg]:size-3.5",
                BAR_LOOK[state],
              )}
            >
              {BAR_ICON[state]}
            </span>
            {BAR_LABEL[state]}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-ink-soft">
        A stay starts in the afternoon and ends at noon, so two guests can share a day but never a
        night. Press an empty night to book it.
      </p>
    </>
  );
}

/** A bar runs from the middle of the first day to the middle of the day of leaving. */
function Placed({
  bar,
  room,
  start,
  length,
}: {
  bar: Bar;
  room: string;
  start: string;
  length: number;
}) {
  const from = nightsBetween(start, bar.from) + 0.5;
  const until = nightsBetween(start, bar.until) + 0.5;
  const left = Math.max(from, 0);
  const right = Math.min(until, length);
  if (right <= left) return null;
  return (
    <BarButton
      bar={bar}
      room={room}
      left={(left / length) * 100}
      width={((right - left) / length) * 100}
      cells={right - left}
      cutLeft={from < 0}
      cutRight={until > length}
    />
  );
}

/** On a phone: one night, the free rooms first. */
function OneNight({
  day,
  week,
  today,
  groups,
  nights,
  roomCount,
  link,
}: View & { day: string; week: string; roomCount: number }) {
  const icon = buttonVariants({ variant: "secondary", size: "icon" });
  const tonight = new Map(nights.filter((n) => n.night === day).map((n) => [n.room_id, n]));
  const bars = barsOf(nights);
  const barOf = (n: NightRow) =>
    bars.find((b) => b.roomId === n.room_id && b.from <= day && b.until > day);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <Link href={link({ day: addDays(day, -7) })} aria-label="Week before" className={icon}>
          <ChevronLeft aria-hidden="true" />
        </Link>
        <h2 className="text-lg font-bold">{monthYear(day)}</h2>
        <Link href={link({ day: addDays(day, 7) })} aria-label="Week after" className={icon}>
          <ChevronRight aria-hidden="true" />
        </Link>
      </div>
      <nav aria-label="Night">
        <ul className="-mx-2 grid grid-cols-7 gap-0.5">
          {dayRange(week, 7).map((d) => {
            const free = roomCount - nights.filter((n) => n.night === d).length;
            return (
              <li key={d}>
                <Link
                  href={link({ day: d })}
                  scroll={false}
                  aria-current={d === day ? "date" : undefined}
                  className={cn(
                    "flex min-h-[72px] flex-col items-center justify-center rounded-lg border-[1.5px]",
                    d === day
                      ? "border-primary bg-primary text-white"
                      : cn("bg-background", d === today ? "border-primary" : LINE),
                  )}
                >
                  <span className="text-[13px] font-semibold">{dayName(d)}</span>
                  <span className="font-display text-lg leading-tight font-bold">
                    {dayNumber(d)}
                  </span>
                  <span className={cn("text-xs font-semibold", d !== day && "text-ink-soft")}>
                    {free <= 0 ? "Full" : `${free} free`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <p className="text-[15px] font-semibold">The night of {fullDay(day)}</p>
      {groups.map(({ type, rooms }) => {
        const free = rooms.filter((r) => !tonight.has(r.id));
        const used = rooms.flatMap((room) => {
          const night = tonight.get(room.id);
          const bar = night && barOf(night);
          return bar ? [{ room, bar }] : [];
        });
        return (
          <section
            key={type.id}
            aria-label={type.name}
            className={cn("overflow-hidden rounded-xl border bg-background", LINE)}
          >
            <div
              className={cn(
                "flex items-center justify-between border-b bg-surface-muted px-4 py-2.5",
                LINE,
              )}
            >
              <h3 className="text-base font-bold">{type.name}</h3>
              <p
                className={cn(
                  "text-sm font-semibold",
                  free.length ? "text-primary-dark" : "text-danger",
                )}
              >
                {free.length ? `${free.length} free` : "Full"}
              </p>
            </div>
            <ul className="divide-y divide-border-strong/40">
              {used.map(({ room, bar }) => (
                <li key={room.id}>
                  <UsedRoom number={room.number} bar={bar} />
                </li>
              ))}
              {free.length > 0 ? (
                <li className="flex items-center justify-between gap-3 px-4 py-3">
                  <p className="text-[15px]">
                    <span className="text-ink-soft">Free: </span>
                    <span className="font-semibold">{free.map((r) => r.number).join(", ")}</span>
                  </p>
                  {day >= today ? (
                    <Link
                      href={`/bookings/new?type=${type.id}&from=${day}`}
                      className={buttonVariants({ variant: "secondary", size: "sm" })}
                    >
                      <Plus aria-hidden="true" />
                      Book<span className="sr-only"> {type.name}</span>
                    </Link>
                  ) : null}
                </li>
              ) : null}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function UsedRoom({ number, bar }: { number: string; bar: Bar }) {
  const inside = (
    <>
      <span className="w-10 shrink-0 font-bold tabular-nums">{number}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{bar.name || BAR_LABEL[bar.state]}</span>
        <span className="block text-sm text-ink-soft">
          {bar.dayUse ? "Day use" : stayWords(bar.from, bar.until)}
        </span>
      </span>
      <span
        className={cn(
          "inline-flex size-9 items-center justify-center rounded-md [&_svg]:size-4",
          BAR_LOOK[bar.state],
        )}
      >
        <span aria-hidden="true">{BAR_ICON[bar.state]}</span>
        <span className="sr-only">{BAR_LABEL[bar.state]}</span>
      </span>
    </>
  );
  const look = "flex min-h-14 items-center gap-3 px-4 py-2";
  return bar.bookingId ? (
    <Link href={`/bookings/${bar.bookingId}`} className={look}>
      {inside}
    </Link>
  ) : (
    <div className={look}>{inside}</div>
  );
}
