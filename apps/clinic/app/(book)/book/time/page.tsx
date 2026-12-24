import { ActionForm, SubmitButton } from "@corex/product/components/action-form";
import { longDay, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { Button } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type * as React from "react";
import { BookDoctor } from "@/components/book-doctor";
import { BookFooter, BookPage, CallUs } from "@/components/book-page";
import { clock, dayAndTime, dayChoices, dayFrom } from "@/lib/booking";
import { shiftDay, timeOf } from "@/lib/clinic";
import { getMine, getTimes, getWelcome, type OnlineTimes } from "@/lib/online";
import { moveBooking } from "../actions";

export const metadata: Metadata = { title: "Choose a time" };

/** Days on the screen at once. */
const SHOWN = 15;

type Props = {
  searchParams: Promise<{
    service?: string;
    doctor?: string;
    day?: string;
    from?: string;
    move?: string;
  }>;
};

/** Step 2: a day and a time. With `move`, another time for a booking of this phone. */
export default async function BookTime({ searchParams }: Props) {
  const [center, params] = await Promise.all([getWelcome(), searchParams]);
  const moving = isUuid(params.move)
    ? (await getMine()).find((b) => b.id === params.move && b.can_change)
    : undefined;
  if (params.move && !moving) redirect("/book/mine");
  const service = center.services.find((s) => s.id === params.service);
  if (!center.open || (!moving && !service)) redirect("/book");
  const doctor = center.doctors.find((d) => d.id === params.doctor)?.id ?? null;
  const today = todayIso(center.timezone);
  const last = shiftDay(today, center.days);
  const asked = dayFrom(params.day);

  let found = await getTimes(doctor, asked);
  // Without a day, or with one that filled up since: the first day with a free time.
  const day = asked && found.days.includes(asked) ? asked : (found.days[0] ?? null);
  if (day && day !== asked) found = await getTimes(doctor, day);

  const keep: Record<string, string> = moving
    ? { move: moving.id }
    : { service: service?.id ?? "" };
  const href = (values: Record<string, string>) =>
    `/book/time?${new URLSearchParams({ ...keep, ...(doctor ? { doctor } : {}), ...values })}`;
  const start = firstShown(params.from, day, today, last);
  const count = Math.min(SHOWN, daysBetween(start, last) + 1);
  const choices = dayChoices(start, count, found.days);
  const page: Omit<React.ComponentProps<typeof BookPage>, "children"> = moving
    ? {
        center,
        title: "Choose another time",
        lead: `Now: ${dayAndTime(moving.starts_at, center.timezone)}`,
        back: { href: "/book/mine", label: "Back to my booking" },
      }
    : {
        center,
        step: 2,
        title: "When can you come?",
        lead: service?.name,
        back: { href: `/book?service=${service?.id}`, label: "Back to what you need" },
      };
  const times = day ? <Times day={day} found={found} timezone={center.timezone} /> : null;

  return (
    <BookPage {...page}>
      {center.doctors.length > 1 ? (
        <BookDoctor
          key={doctor ?? "any"}
          doctors={center.doctors}
          chosen={doctor ?? ""}
          keep={{ ...keep, ...(day ? { day } : {}) }}
        />
      ) : null}
      {day ? (
        <>
          <nav aria-label="Days" className="flex flex-col gap-3">
            <ul className="grid grid-cols-5 gap-2">
              {choices.map((c) => (
                <li key={c.day}>
                  <DayLink
                    choice={c}
                    open={c.day === day}
                    href={href({ day: c.day, ...(start === today ? {} : { from: start }) })}
                  />
                </li>
              ))}
            </ul>
            <p className="text-[15px] text-ink-soft">Crossed-out days are full or closed.</p>
            {start > today || shiftDay(start, count) <= last ? (
              <p className="flex flex-wrap gap-x-6">
                {start > today ? (
                  <Link
                    scroll={false}
                    className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                    href={href({ day, from: shiftDay(start, -SHOWN) })}
                  >
                    Earlier days
                  </Link>
                ) : null}
                {shiftDay(start, count) <= last ? (
                  <Link
                    scroll={false}
                    className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                    href={href({ day, from: shiftDay(start, count) })}
                  >
                    Later days
                  </Link>
                ) : null}
              </p>
            ) : null}
          </nav>
          {moving ? (
            <ActionForm
              action={moveBooking}
              resetOnSuccess={false}
              aria-label="Choose another time"
              className="flex-1 gap-5"
            >
              <input type="hidden" name="booking" value={moving.id} />
              <input type="hidden" name="doctor" value={doctor ?? ""} />
              {times}
              <BookFooter>
                <SubmitButton variant="accent" size="lg" pendingLabel="Moving...">
                  Move my booking
                </SubmitButton>
              </BookFooter>
            </ActionForm>
          ) : (
            <form action="/book/details" className="flex flex-1 flex-col gap-5">
              <input type="hidden" name="service" value={service?.id} />
              {doctor ? <input type="hidden" name="doctor" value={doctor} /> : null}
              {times}
              <BookFooter>
                <Button type="submit" variant="accent" size="lg">
                  Your details
                </Button>
              </BookFooter>
            </form>
          )}
        </>
      ) : (
        <CallUs phone={center.phone}>
          {doctor
            ? "This doctor has no free time in the coming days. Choose any doctor who is free, or call us."
            : `There is no free time in the next ${center.days} days.`}
        </CallUs>
      )}
    </BookPage>
  );
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** The first day of the shown part: the asked one, or the part with the open day in it. */
function firstShown(asked: string | undefined, day: string | null, today: string, last: string) {
  const first = dayFrom(asked);
  if (first && first <= last) return first < today ? today : first;
  const part = day ? Math.floor(daysBetween(today, day) / SHOWN) : 0;
  return shiftDay(today, part * SHOWN);
}

function DayLink({
  choice: { day, weekday, number, free },
  open,
  href,
}: {
  choice: ReturnType<typeof dayChoices>[number];
  open: boolean;
  href: string;
}) {
  const box = "flex min-h-[68px] flex-col items-center justify-center rounded-xl border";
  const words = (
    <>
      <span className="sr-only">
        {longDay(day)}
        {free ? "" : ", full or closed"}
      </span>
      <span aria-hidden="true" className="text-sm">
        {weekday}
      </span>
      <span
        aria-hidden="true"
        className={cn("font-display text-xl font-bold", !free && "line-through")}
      >
        {number}
      </span>
    </>
  );
  if (!free)
    return (
      <span className={cn(box, "border-border-subtle bg-surface-muted text-muted")}>{words}</span>
    );
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={open ? "date" : undefined}
      className={cn(
        box,
        "transition-colors duration-150",
        open
          ? "border-primary bg-primary text-white"
          : "border-border bg-background text-ink hover:border-primary",
      )}
    >
      {words}
    </Link>
  );
}

function Times({ day, found, timezone }: { day: string; found: OnlineTimes; timezone: string }) {
  const list = found.times.map((t) => ({ ...t, time: timeOf(t.at, timezone) }));
  const parts = [
    ["Morning", list.filter((t) => t.time < "12:00")],
    ["Afternoon", list.filter((t) => t.time >= "12:00")],
  ] as const;
  return (
    <fieldset key={day} className="flex min-w-0 flex-col gap-4">
      <legend className="mb-3 font-display text-xl font-bold">{longDay(day)}</legend>
      {parts.map(([name, times]) =>
        times.length ? (
          <div key={name} role="group" aria-label={name} className="flex flex-col gap-2">
            <p aria-hidden="true" className="font-semibold text-ink-soft">
              {name}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {times.map((t) => (
                <label
                  key={t.at}
                  className={cn(
                    "flex min-h-13 items-center justify-center rounded-xl border px-1 text-center font-semibold",
                    t.free
                      ? "cursor-pointer border-border bg-background transition-colors duration-150 hover:border-primary has-checked:border-primary has-checked:bg-primary has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
                      : "border-border-subtle bg-surface-muted text-muted line-through",
                  )}
                >
                  <input
                    type="radio"
                    name="at"
                    value={t.at}
                    required
                    disabled={!t.free}
                    className="sr-only scroll-mb-32"
                  />
                  <span>{clock(t.time)}</span>
                </label>
              ))}
            </div>
          </div>
        ) : null,
      )}
    </fieldset>
  );
}
