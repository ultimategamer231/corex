"use client";

import { money } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { Button } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Check, Minus, Plus } from "lucide-react";
import type * as React from "react";
import { useEffect, useState } from "react";
import type { KnownGuest } from "@/app/(app)/bookings/actions";
import { type Busy, hallBusy, saveEvent } from "@/app/(app)/halls/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Facts, Lines } from "@/components/bits";
import { Choice } from "@/components/choice";
import { GuestPicker } from "@/components/guest-picker";
import { isDay } from "@/lib/days";
import type { EventPackage, Hall } from "@/lib/event-data";
import {
  eventCost,
  HALF_HOURS,
  type HallPrices,
  isBefore,
  type Local,
  localEnd,
  localTime,
  whenWords,
} from "@/lib/events";

/** An event that is there already. Its prices were agreed and stay. */
export type EventNow = {
  id: string;
  name: string;
  hall: string;
  by: "hour" | "day";
  price: number;
  setupPrice: number;
  setup: Local;
  start: Local;
  end: Local;
  clear: Local;
  people: number;
  packages: { id: string; count: number; price: number }[];
  tables: string | null;
  food_at: string | null;
  pay_by: string | null;
  note: string | null;
  company: { id: string; name: string } | null;
};

const same = (a: Local, b: Local) => a.day === b.day && a.time === b.time;

/** A day and a half hour. The end of something can be midnight, written 24:00. */
function Moment({
  name,
  label,
  value,
  min,
  end = false,
  onChange,
}: {
  name: string;
  label: string;
  value: Local;
  min?: string;
  end?: boolean;
  onChange: (value: Local) => void;
}) {
  const times = end ? [...HALF_HOURS.slice(1), "24:00"] : HALF_HOURS;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
      <FormField name={`${name}_day`} label={label} required>
        <Input
          type="date"
          min={min}
          value={value.day}
          onChange={(e) => onChange({ ...value, day: e.target.value })}
        />
      </FormField>
      <FormField name={`${name}_time`} label="Time">
        <Select
          aria-label={`${label}, time`}
          value={value.time}
          onChange={(e) => onChange({ ...value, time: e.target.value })}
        >
          {times.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
      </FormField>
    </div>
  );
}

export function EventForm({
  today,
  day,
  halls,
  packages,
  companies = [],
  guest,
  event,
  timezone,
  currency,
}: {
  today: string;
  /** For a new event: the day that was pressed. */
  day: string;
  halls: Hall[];
  packages: EventPackage[];
  companies?: { id: string; name: string }[];
  guest: KnownGuest | null;
  event?: EventNow;
  timezone: string;
  currency: string;
}) {
  const [id] = useState(() => event?.id ?? crypto.randomUUID());
  const [hallId, setHall] = useState(event?.hall ?? halls[0]?.id ?? "");
  const hall = halls.find((h) => h.id === hallId);
  const [wanted, setBy] = useState<"hour" | "day">(event?.by ?? "day");
  const [start, setStart] = useState<Local>(event?.start ?? { day, time: "12:00" });
  const [end, setEnd] = useState<Local>(event?.end ?? { day, time: "22:00" });
  const [setup, setSetup] = useState<Local>(event?.setup ?? { day, time: "08:00" });
  const [clear, setClear] = useState<Local>(event?.clear ?? { day, time: "24:00" });
  const [around, setAround] = useState(
    event ? !same(event.setup, event.start) || !same(event.clear, event.end) : false,
  );
  const [people, setPeople] = useState(event ? String(event.people) : "");
  const [counts, setCounts] = useState<Record<string, number>>(
    Object.fromEntries(event?.packages.map((p) => [p.id, p.count]) ?? []),
  );
  const [company, setCompany] = useState(event?.company?.id ?? "");
  const [found, setFound] = useState<{ of: string; list: Busy[] } | null>(null);

  const valid = [start, end, ...(around ? [setup, clear] : [])].every((m) => isDay(m.day));
  const from = around ? setup : start;
  const until = around ? clear : end;
  // An answer for other days or another hall says nothing.
  const asked = `${hallId} ${from.day} ${until.day}`;
  const busy = found?.of === asked ? found.list : null;
  useEffect(() => {
    if (!valid || !hallId) return;
    let old = false;
    const timer = setTimeout(() => {
      void hallBusy(hallId, from.day, until.day)
        .then((list) => {
          if (!old) setFound({ of: asked, list: list.filter((e) => e.id !== id) });
        })
        // The database looks again when the event is saved.
        .catch(() => {
          if (!old) setFound(null);
        });
    }, 250);
    return () => {
      old = true;
      clearTimeout(timer);
    };
  }, [asked, hallId, from.day, until.day, valid, id]);

  /** The end moves with the start, so that one change is enough for most events. */
  const moveStart = (next: Local) => {
    setStart(next);
    if (!isDay(next.day) || next.day === start.day) return;
    if (end.day === start.day || isBefore(end, next)) setEnd({ ...end, day: next.day });
    if (setup.day === start.day || isBefore(next, setup)) setSetup({ ...setup, day: next.day });
    if (clear.day === start.day || isBefore(clear, next)) setClear({ ...clear, day: next.day });
  };

  const by =
    hall && (wanted === "hour" ? hall.hour_minor : hall.day_minor) !== null
      ? wanted
      : hall?.day_minor === null
        ? "hour"
        : "day";
  const agreed = event && event.hall === hallId ? event : null;
  const prices: HallPrices = {
    hour: agreed?.by === "hour" ? agreed.price : (hall?.hour_minor ?? null),
    day: agreed?.by === "day" ? agreed.price : (hall?.day_minor ?? null),
    setup: agreed ? agreed.setupPrice : (hall?.setup_minor ?? 0),
  };
  const priceOf = (p: EventPackage) =>
    event?.packages.find((x) => x.id === p.id)?.price ?? p.price_minor;
  const chosen = packages.filter((p) => (counts[p.id] ?? 0) > 0);
  const guests = Number(people) || 0;
  const ordered =
    valid &&
    isBefore(start, end) &&
    (!around || (!isBefore(start, setup) && !isBefore(clear, end)));
  const lines = ordered
    ? eventCost({
        by,
        prices,
        setup: from,
        start,
        end,
        clear: until,
        people: guests,
        packages: chosen.map((p) => ({
          name: p.name,
          perGuest: p.per_guest,
          price: priceOf(p),
          count: counts[p.id] ?? 1,
        })),
      })
    : [];
  const clash = ordered
    ? busy?.find(
        (b) =>
          isBefore(from, localEnd(b.clear_until, timezone)) &&
          isBefore(localTime(b.setup_from, timezone), until),
      )
    : undefined;
  const tooMany = hall !== undefined && guests > hall.people;
  const payer = event?.company ?? companies.find((c) => c.id === company);

  return (
    <ActionForm
      action={saveEvent}
      resetOnSuccess={false}
      aria-label={event ? "Change the event" : "New event"}
      className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:[&>:is([role=alert],[role=status])]:col-span-2"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="by" value={by} />
      <input
        type="hidden"
        name="packages"
        value={JSON.stringify(chosen.map((p) => ({ id: p.id, count: counts[p.id] })))}
      />
      <div className="flex min-w-0 flex-col gap-6">
        <Panel id="when" title="Hall and time">
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_9rem]">
              <FormField name="hall" label="Hall" required>
                <Select value={hallId} onChange={(e) => setHall(e.target.value)}>
                  {halls.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}, up to {h.people} people
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField name="people" label="How many people" required>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={5000}
                  value={people}
                  onChange={(e) => setPeople(e.target.value)}
                />
              </FormField>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Moment
                name="from"
                label="Starts"
                min={event ? undefined : today}
                value={start}
                onChange={moveStart}
              />
              <Moment
                name="until"
                label="Ends"
                min={start.day}
                end
                value={end}
                onChange={(next) => {
                  setEnd(next);
                  if (isDay(next.day) && isBefore(clear, next)) setClear(next);
                }}
              />
            </div>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
              <input
                type="checkbox"
                name="around"
                checked={around}
                onChange={(e) => setAround(e.target.checked)}
                className="size-[22px] shrink-0 accent-primary"
              />
              Keep the hall free before and after, to set up and to clear
            </label>
            {around ? (
              <div className="grid gap-4 md:grid-cols-2">
                <Moment name="setup" label="Setting up from" value={setup} onChange={setSetup} />
                <Moment name="clear" label="Clear again at" end value={clear} onChange={setClear} />
              </div>
            ) : null}
            <div aria-live="polite">
              {!ordered ? (
                <Alert tone="warning">
                  The event ends after it starts. Setting up is before it, and clearing after it.
                </Alert>
              ) : tooMany ? (
                <Alert tone="warning">
                  {hall.name} is for up to {hall.people} people.
                </Alert>
              ) : clash ? (
                <Alert tone="danger">
                  {hall?.name} is not free then: {clash.name},{" "}
                  {whenWords(clash.setup_from, clash.clear_until, timezone, today)}.
                </Alert>
              ) : busy ? (
                <p className="text-[15px] font-semibold text-primary-dark">
                  {hall?.name} is free then.
                </p>
              ) : null}
            </div>
            {hall?.hour_minor !== null && hall?.day_minor !== null ? (
              <Choice
                name="by_choice"
                label="Price"
                value={by}
                onChange={setBy}
                options={[
                  { value: "day", label: `${money(prices.day, currency)} a day` },
                  { value: "hour", label: `${money(prices.hour, currency)} an hour` },
                ]}
              />
            ) : null}
          </div>
        </Panel>
        {packages.length > 0 ? (
          <Panel id="packages" title="Packages">
            <Lines>
              {packages.map((p) => {
                const n = counts[p.id] ?? 0;
                const set = (to: number) => setCounts((c) => ({ ...c, [p.id]: to }));
                return (
                  <li
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
                  >
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="font-semibold">{p.name}</p>
                      <p className="text-sm text-muted">
                        {money(priceOf(p), currency)}{" "}
                        {p.per_guest ? "for each guest" : "for the event"}
                      </p>
                    </div>
                    {p.per_guest ? (
                      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
                        <input
                          type="checkbox"
                          checked={n > 0}
                          onChange={(e) => set(e.target.checked ? 1 : 0)}
                          className="size-[22px] shrink-0 accent-primary"
                        />
                        For everybody<span className="sr-only">, {p.name}</span>
                      </label>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="secondary"
                          size="icon"
                          aria-label={`One less ${p.name}`}
                          disabled={n === 0}
                          onClick={() => set(n - 1)}
                        >
                          <Minus aria-hidden="true" />
                        </Button>
                        <span
                          role="status"
                          aria-label={`${p.name}, how many`}
                          className="w-9 text-center font-display text-lg font-bold tabular-nums"
                        >
                          {n}
                        </span>
                        <Button
                          variant="secondary"
                          size="icon"
                          aria-label={`One more ${p.name}`}
                          disabled={n >= 999}
                          onClick={() => set(n + 1)}
                        >
                          <Plus aria-hidden="true" />
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </Lines>
          </Panel>
        ) : null}
        <Panel id="who" title="Who arranges it">
          <div className="flex flex-col gap-4">
            <FormField
              name="event_name"
              label="Name of the event"
              hint="For example: Kollie wedding"
              required
            >
              <Input defaultValue={event?.name} maxLength={120} autoComplete="off" />
            </FormField>
            <GuestPicker chosen={guest} about="this event" />
            {event ? (
              <input type="hidden" name="company" value={company} />
            ) : companies.length > 0 ? (
              <FormField name="company" label="Who pays?">
                <Select value={company} onChange={(e) => setCompany(e.target.value)}>
                  <option value="">This person, on a bill for the event</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}, on its invoice of the month
                    </option>
                  ))}
                </Select>
              </FormField>
            ) : null}
          </div>
        </Panel>
        <Panel id="details" title="For the staff">
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_9rem]">
              <FormField name="tables" label="Tables and chairs">
                <Input
                  defaultValue={event?.tables ?? ""}
                  placeholder="For example: 9 round tables, 10 chairs each"
                  maxLength={200}
                />
              </FormField>
              <FormField name="food_at" label="Food at">
                <Input type="time" defaultValue={event?.food_at?.slice(0, 5) ?? ""} />
              </FormField>
            </div>
            <FormField name="note" label="Note">
              <Input defaultValue={event?.note ?? ""} maxLength={500} />
            </FormField>
          </div>
        </Panel>
      </div>
      <Panel id="sum" title={payer ? `For ${payer.name}` : "Price"} className="xl:sticky xl:top-20">
        <div className="flex flex-col gap-4">
          <Facts
            rows={[
              ...lines.map((l): [string, React.ReactNode] => [
                l.what,
                <span key={l.what} className="whitespace-nowrap">
                  {money(l.minor, currency)}
                </span>,
              ]),
              [
                "Total",
                <span key="t" className="font-display text-xl font-bold" data-testid="total">
                  {money(
                    lines.reduce((t, l) => t + l.minor, 0),
                    currency,
                  )}
                </span>,
              ],
            ]}
          />
          <p className="text-sm text-ink-soft">
            {event
              ? "What was agreed keeps its price. What you add by hand on the page of the event stays too."
              : "This price stays, also if the price list changes later."}
          </p>
          {payer ? null : (
            <>
              <FormField
                name="pay_by"
                label="Everything is paid by"
                hint="Empty: on the day it starts"
              >
                <Input type="date" defaultValue={event?.pay_by ?? ""} max={start.day} />
              </FormField>
              {event ? null : (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
                  <input
                    type="checkbox"
                    name="hold"
                    className="size-[22px] shrink-0 accent-primary"
                  />
                  Wait 48 hours for a deposit, then free the hall
                </label>
              )}
            </>
          )}
          <SubmitButton
            variant="accent"
            className="w-full"
            disabled={!ordered || clash !== undefined || tooMany}
          >
            <Check aria-hidden="true" />
            {event ? "Save the changes" : "Save the event"}
          </SubmitButton>
        </div>
      </Panel>
    </ActionForm>
  );
}
