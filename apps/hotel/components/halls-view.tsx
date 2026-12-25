import { money } from "@corex/product/format";
import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";
import { EVENT_LOOK } from "@/components/event-look";
import { dayName, dayNumber, fullDay, weekday } from "@/lib/days";
import type { EventRow, Hall } from "@/lib/event-data";
import { type Block, blocksOf, EVENT_LABEL, type EventState, type Times } from "@/lib/events";

type Shown = EventRow & Times;
const LINE = "border-border-strong/40";

export const hallPrice = (h: Hall, currency: string) =>
  [
    h.day_minor === null ? "" : `${money(h.day_minor, currency)} a day`,
    h.hour_minor === null ? "" : `${money(h.hour_minor, currency)} an hour`,
  ]
    .filter(Boolean)
    .join(", ");

function EventBlock({ block, small = false }: { block: Block<Shown>; small?: boolean }) {
  const { event, setup, time, blocked } = block;
  const state = event.state as Exclude<EventState, "cancelled">;
  return (
    <Link
      href={`/halls/${event.id}`}
      prefetch={false}
      className={cn(
        "block min-h-11 rounded-md px-2 py-1.5 hover:outline-2 hover:outline-primary",
        EVENT_LOOK[setup && state !== "over" ? "setup" : state],
      )}
    >
      <span className="block text-[13px] font-semibold">{time}</span>
      <span className={cn("block text-sm leading-snug font-bold", small && "truncate")}>
        {event.name}
        {setup ? ", setting up or clearing" : ""}
      </span>
      {small ? (
        <span className="block truncate text-[13px]">{event.hall_name}</span>
      ) : blocked ? (
        <span className="block text-[13px]">Blocked {blocked}</span>
      ) : null}
      <span className="sr-only">
        {event.hall_name}. {EVENT_LABEL[state]}
      </span>
    </Link>
  );
}

function DayHead({ day, today }: { day: string; today: string }) {
  return (
    <>
      <span className="block text-[13px] font-semibold">
        {day === today ? "Today" : dayName(day)}
      </span>
      <span className="block font-display text-lg leading-tight font-bold">{dayNumber(day)}</span>
    </>
  );
}

/** Halls down, days across, as in the calendar of the rooms. */
export function HallsWeek({
  halls,
  events,
  days,
  today,
  timezone,
  currency,
}: {
  halls: Hall[];
  events: Shown[];
  days: string[];
  today: string;
  timezone: string;
  currency: string;
}) {
  return (
    <div
      className={cn("overflow-x-auto rounded-xl border bg-background", LINE)}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be keyboard focusable
      tabIndex={0}
      role="region"
      aria-label="Halls this week"
    >
      <table className="w-full min-w-[920px] table-fixed border-collapse">
        <thead>
          <tr>
            <th
              scope="col"
              className={cn(
                "w-44 border-r border-b bg-surface-muted px-4 text-left text-[13px] font-semibold text-ink-soft",
                LINE,
              )}
            >
              Hall
            </th>
            {days.map((d) => (
              <th
                key={d}
                scope="col"
                className={cn(
                  "border-r border-b py-2 text-center last:border-r-0",
                  LINE,
                  d === today ? "bg-primary text-white" : "bg-surface-muted text-ink-soft",
                )}
              >
                <DayHead day={d} today={today} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {halls.map((h) => {
            const blocks = blocksOf(
              events.filter((e) => e.hall_id === h.id),
              days,
              timezone,
            );
            return (
              <tr key={h.id} className="group">
                <th
                  scope="row"
                  className={cn(
                    "border-r border-b px-4 py-3 text-left align-top font-normal group-last:border-b-0",
                    LINE,
                  )}
                >
                  <span className="block font-bold wrap-anywhere">{h.name}</span>
                  <span className="block text-sm text-ink-soft">Up to {h.people} people</span>
                  <span className="block text-sm text-ink-soft">{hallPrice(h, currency)}</span>
                </th>
                {days.map((d) => (
                  <td
                    key={d}
                    className={cn(
                      "h-28 border-r border-b p-1.5 align-top group-last:border-b-0 last:border-r-0",
                      LINE,
                      d === today ? "bg-tint/60" : weekday(d) % 6 === 0 && "bg-surface",
                    )}
                  >
                    <div className="flex flex-col gap-1.5">
                      {(blocks.get(d) ?? []).map((b) => (
                        <EventBlock key={b.event.id} block={b} />
                      ))}
                    </div>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Whole weeks, all halls together. Days of the other months stay empty. */
export function HallsMonth({
  events,
  days,
  month,
  today,
  timezone,
}: {
  events: Shown[];
  days: string[];
  month: string;
  today: string;
  timezone: string;
}) {
  const blocks = blocksOf(events, days, timezone);
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  return (
    <div className={cn("overflow-hidden rounded-xl border bg-background", LINE)}>
      <table className="w-full table-fixed border-collapse" aria-label="Halls this month">
        <thead>
          <tr>
            {days.slice(0, 7).map((d) => (
              <th
                key={d}
                scope="col"
                className={cn(
                  "border-r border-b bg-surface-muted py-2 text-center text-[13px] font-semibold text-ink-soft last:border-r-0",
                  LINE,
                )}
              >
                {dayName(d)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]} className="group">
              {week.map((d) => (
                <td
                  key={d}
                  className={cn(
                    "h-24 border-r border-b p-1.5 align-top group-last:border-b-0 last:border-r-0",
                    LINE,
                    d.slice(0, 7) !== month
                      ? "bg-surface-muted"
                      : d === today
                        ? "bg-tint/60"
                        : weekday(d) % 6 === 0 && "bg-surface",
                  )}
                >
                  {d.slice(0, 7) === month ? (
                    <>
                      <p
                        className={cn(
                          "mb-1 px-1 text-sm font-bold",
                          d === today ? "text-primary-dark" : "text-ink-soft",
                        )}
                      >
                        {d === today ? `${dayNumber(d)}, today` : dayNumber(d)}
                      </p>
                      <div className="flex flex-col gap-1">
                        {(blocks.get(d) ?? []).map((b) => (
                          <EventBlock key={b.event.id} block={b} small />
                        ))}
                      </div>
                    </>
                  ) : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The same days under each other, for a phone. Days without anything are left out. */
export function HallsList({
  events,
  days,
  today,
  timezone,
}: {
  events: Shown[];
  days: string[];
  today: string;
  timezone: string;
}) {
  const blocks = [...blocksOf(events, days, timezone)].filter(([, list]) => list.length > 0);
  if (blocks.length === 0)
    return (
      <p className="rounded-xl bg-surface-muted p-4 text-[15px] text-ink-soft">
        All halls are free on these days.
      </p>
    );
  return (
    <div className="flex flex-col gap-5">
      {blocks.map(([day, list]) => (
        <section key={day} aria-label={fullDay(day)} className="flex flex-col gap-2">
          <h3 className="font-bold">{day === today ? "Today" : fullDay(day)}</h3>
          {list.map((b) => (
            <EventBlock key={b.event.id} block={b} small />
          ))}
        </section>
      ))}
    </div>
  );
}

const LEGEND = [
  ["booked", "Booked"],
  ["waiting", "Waits for the deposit"],
  ["now", "Now"],
  ["setup", "Setting up or clearing, the hall is blocked"],
  ["over", "Over"],
] as const;

export function HallsLegend() {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-soft">
      {LEGEND.map(([look, label]) => (
        <li key={look} className="flex items-center gap-2">
          <span aria-hidden="true" className={cn("h-5 w-8 rounded-md", EVENT_LOOK[look])} />
          {label}
        </li>
      ))}
    </ul>
  );
}
