"use client";

import { Button } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import Form from "next/form";
import * as React from "react";
import {
  addDays,
  dayNumber,
  fullDay,
  monthYear,
  nightsBetween,
  nightWords,
  stayWords,
} from "@/lib/days";
import { lastMonth, monthDays, nextMonth, type Stay, tapDay } from "@/lib/stay";
import { BookFooter } from "./book-page";

const WEEK = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

/** The first question of the booking page: a calendar to tap two days, and how many people. */
export function DayPicker({
  today,
  lastDay,
  nights,
  stay,
}: {
  today: string;
  /** The last day somebody can arrive. */
  lastDay: string;
  /** The longest stay. */
  nights: number;
  stay: Stay | null;
}) {
  const [days, setDays] = React.useState<{ from: string | null; until: string | null }>({
    from: stay?.from ?? null,
    until: stay?.until ?? null,
  });
  const [month, setMonth] = React.useState((stay?.from ?? today).slice(0, 7));
  const [missing, setMissing] = React.useState(false);
  const { from, until } = days;
  const count = from && until ? nightsBetween(from, until) : 0;
  const tooLong = count > nights;
  // While the day of leaving is chosen, it may be after the last day of arrival.
  const end = addDays(lastDay, nights);
  const last = from && !until ? end : lastDay;
  const words = !from
    ? "Tap the day you arrive."
    : !until
      ? `You arrive on ${fullDay(from)}. Now tap the day you leave.`
      : stayWords(from, until);
  return (
    <Form
      action="/book/rooms"
      className="flex flex-1 flex-col gap-5"
      aria-label="Your stay"
      onSubmit={(event) => {
        if (from && until && !tooLong) return;
        event.preventDefault();
        setMissing(true);
      }}
    >
      <section
        aria-labelledby="month"
        className="rounded-xl border border-border bg-background px-2 pt-2 pb-3"
      >
        <div className="flex items-center justify-between">
          <Step
            label="The month before"
            disabled={month <= today.slice(0, 7)}
            onClick={() => setMonth(lastMonth(month))}
          >
            <ChevronLeft aria-hidden="true" />
          </Step>
          <h2 id="month" aria-live="polite" className="font-semibold">
            {monthYear(`${month}-01`)}
          </h2>
          <Step
            label="The next month"
            disabled={month >= end.slice(0, 7)}
            onClick={() => setMonth(nextMonth(month))}
          >
            <ChevronRight aria-hidden="true" />
          </Step>
        </div>
        <div
          aria-hidden="true"
          className="grid grid-cols-7 pb-1 text-center text-sm font-semibold text-muted"
        >
          {WEEK.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1">
          {monthDays(month).map((day, i) =>
            day === null ? (
              <span key={i} />
            ) : (
              <button
                key={day}
                type="button"
                disabled={day < today || day > last}
                aria-pressed={day === from || day === until}
                onClick={() => {
                  setDays(tapDay(days, day));
                  setMissing(false);
                }}
                className={cn(
                  "relative h-11 min-w-0 cursor-pointer text-base font-semibold tabular-nums disabled:cursor-default disabled:font-normal disabled:text-muted/70",
                  "rounded-lg hover:not-disabled:bg-tint focus-visible:z-10",
                  from && until && day > from && day < until && "rounded-none bg-tint",
                  day === from && "bg-primary text-white hover:not-disabled:bg-primary",
                  day === from && until && "rounded-r-none",
                  day === until &&
                    "rounded-l-none bg-primary text-white hover:not-disabled:bg-primary",
                )}
              >
                <span aria-hidden="true">{dayNumber(day)}</span>
                <span className="sr-only">
                  {fullDay(day)}
                  {day === from ? ", arrive" : day === until ? ", leave" : ""}
                </span>
              </button>
            ),
          )}
        </div>
      </section>
      <p
        role="status"
        className={cn("text-center font-semibold", (missing || tooLong) && "text-danger")}
      >
        {tooLong
          ? `You can book up to ${nightWords(nights)} here. Call us for a longer stay.`
          : words}
      </p>
      <div className="divide-y divide-border rounded-xl border border-border bg-background px-4">
        <People name="adults" label="Adults" least={1} first={stay?.adults ?? 2} />
        <People name="children" label="Children" least={0} first={stay?.children ?? 0} />
      </div>
      <input type="hidden" name="from" value={from ?? ""} />
      <input type="hidden" name="until" value={until ?? ""} />
      <BookFooter>
        <Button type="submit" variant="accent" size="lg">
          {count > 0 ? `See rooms for ${nightWords(count)}` : "See rooms"}
        </Button>
      </BookFooter>
    </Form>
  );
}

function Step({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button variant="ghost" size="icon" aria-label={label} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  );
}

function People({
  name,
  label,
  least,
  first,
}: {
  name: string;
  label: string;
  least: number;
  first: number;
}) {
  const [n, setN] = React.useState(first);
  return (
    <div role="group" aria-label={label} className="flex items-center gap-3 py-3">
      <span className="flex-1 font-semibold">{label}</span>
      <Button
        variant="secondary"
        size="icon"
        aria-label={`Fewer ${label.toLowerCase()}`}
        disabled={n <= least}
        onClick={() => setN(n - 1)}
      >
        <Minus aria-hidden="true" />
      </Button>
      <output aria-live="polite" className="w-8 text-center text-lg font-bold tabular-nums">
        {n}
      </output>
      <Button
        variant="secondary"
        size="icon"
        aria-label={`More ${label.toLowerCase()}`}
        disabled={n >= 20}
        onClick={() => setN(n + 1)}
      >
        <Plus aria-hidden="true" />
      </Button>
      <input type="hidden" name={name} value={n} />
    </div>
  );
}
