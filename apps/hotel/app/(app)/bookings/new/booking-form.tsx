"use client";

import { Alert } from "@corex/ui/components/alert";
import { money } from "@corex/product/format";
import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { Check, Minus, Plus } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Facts, Lines } from "@/components/bits";
import { WhoPays } from "@/components/who-pays";
import { Panel } from "@corex/ui/components/dashboard";
import type { Payer } from "@/lib/company-data";
import { DESK_SOURCES, type Offer, SOURCES } from "@/lib/bookings";
import { addDays, dayName, dayRange, nightsBetween, nightWords } from "@/lib/days";
import { type KnownGuest, saveBooking } from "../actions";
import { getOffers } from "../offers";

export type FirstChoice = {
  from: string;
  until: string;
  type?: string;
  room?: { id: string; number: string; type: string };
};

export function BookingForm({
  today,
  first,
  offers: firstOffers,
  weekend,
  currency,
  guest,
  payers,
  event,
}: {
  today: string;
  first: FirstChoice;
  offers: Offer[];
  /** Days of the week with the weekend price, 0 is Sunday. */
  weekend: string;
  currency: string;
  guest: KnownGuest | null;
  payers: readonly Payer[];
  /** Rooms for an event in a hall. */
  event?: string;
}) {
  const [id] = useState(() => crypto.randomUUID());
  const [from, setFrom] = useState(first.from);
  const [until, setUntil] = useState(first.until);
  const [dayUse, setDayUse] = useState(false);
  const [room, setRoom] = useState(first.room);
  const [offers, setOffers] = useState(firstOffers);
  const [counts, setCounts] = useState<Record<string, number>>(
    first.room ? { [first.room.type]: 1 } : first.type ? { [first.type]: 1 } : {},
  );
  const [company, setCompany] = useState("");
  const [failed, setFailed] = useState(false);
  const [loading, load] = useTransition();
  const [started, setStarted] = useState(false);
  const nights = dayUse ? 1 : nightsBetween(from, until);
  const valid = Number.isFinite(nights) && nights > 0 && from >= today;

  // The rooms and prices follow the days.
  useEffect(() => {
    if (!started || !valid) return;
    load(async () => {
      try {
        const next = await getOffers(from, dayUse ? from : until, dayUse, company);
        setFailed(false);
        setOffers(next);
        setCounts((now) =>
          Object.fromEntries(next.map((o) => [o.type_id, Math.min(now[o.type_id] ?? 0, o.free)])),
        );
      } catch {
        setFailed(true);
      }
    });
  }, [from, until, dayUse, company, valid, started]);

  const change = (run: () => void) => {
    setStarted(true);
    run();
  };
  const usable = valid && !failed ? offers.filter((o) => o.total_minor !== null) : [];
  const chosen = usable.flatMap((o) => {
    const n = counts[o.type_id] ?? 0;
    return n > 0 ? [{ offer: o, n }] : [];
  });
  const roomFree = room && usable.some((o) => o.rooms.some((r) => r.id === room.id));
  const picks = chosen.flatMap(({ offer, n }) =>
    Array.from({ length: n }, (_, i) => ({
      type: offer.type_id,
      room: i === 0 && roomFree && room.type === offer.type_id ? room.id : null,
    })),
  );
  const total = chosen.reduce((sum, { offer, n }) => sum + (offer.total_minor ?? 0) * n, 0);
  const payer = payers.find((p) => p.id === company);
  const stay = dayUse ? "day use" : nightWords(nights);
  const dearer = dayUse
    ? []
    : dayRange(from, valid ? Math.min(nights, 7) : 0).filter((d) =>
        weekend.includes(String(new Date(`${d}T00:00:00Z`).getUTCDay())),
      );

  return (
    <ActionForm
      action={saveBooking}
      resetOnSuccess={false}
      aria-label="New booking"
      className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:[&>:is([role=alert],[role=status])]:col-span-2"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="rooms" value={JSON.stringify(picks)} />
      {event ? <input type="hidden" name="event" value={event} /> : null}
      <div className="flex min-w-0 flex-col gap-6">
        <Panel id="when" title="When">
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <FormField name="from" label="Arrives" required>
                <Input
                  type="date"
                  min={today}
                  value={from}
                  onChange={(e) =>
                    change(() => {
                      const day = e.target.value;
                      setFrom(day);
                      if (day && day >= until) setUntil(addDays(day, 1));
                    })
                  }
                />
              </FormField>
              <FormField
                name="until"
                label="Leaves"
                required={!dayUse}
                className={cn(dayUse && "hidden")}
              >
                <Input
                  type="date"
                  min={from ? addDays(from, 1) : today}
                  value={until}
                  onChange={(e) => change(() => setUntil(e.target.value))}
                />
              </FormField>
              <FormField name="adults" label="Adults">
                <Input type="number" min={1} max={200} defaultValue={2} inputMode="numeric" />
              </FormField>
              <FormField name="children" label="Children">
                <Input type="number" min={0} max={200} defaultValue={0} inputMode="numeric" />
              </FormField>
            </div>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
              <input
                type="checkbox"
                name="day_use"
                checked={dayUse}
                onChange={(e) => change(() => setDayUse(e.target.checked))}
                className="size-[22px] shrink-0 accent-primary"
              />
              Day use only, the guest does not stay for the night
            </label>
            {valid && !dayUse ? (
              <p className="text-[15px] text-ink-soft">
                {nightWords(nights)}
                {dearer.length > 0
                  ? `. ${dearer.map(dayName).join(" and ")} ${dearer.length > 1 ? "have" : "has"} the weekend price.`
                  : "."}
              </p>
            ) : null}
          </div>
        </Panel>
        <Panel
          id="rooms"
          title={
            !valid
              ? "Rooms"
              : dayUse
                ? "Rooms free on this day"
                : nights === 1
                  ? "Rooms free that night"
                  : `Rooms free on all ${nights} nights`
          }
        >
          {failed ? (
            <Alert tone="warning">
              The free rooms could not be loaded. Check the internet and change the days again.
            </Alert>
          ) : usable.length === 0 ? (
            <p className="text-[15px] text-ink-soft">
              {valid
                ? dayUse
                  ? "No room type has a price for day use."
                  : "There are no rooms yet."
                : "Choose the days first."}
            </p>
          ) : (
            <Lines className={cn("transition-opacity", loading && "opacity-50")}>
              {usable.map((o) => {
                const n = counts[o.type_id] ?? 0;
                const set = (to: number) => setCounts((c) => ({ ...c, [o.type_id]: to }));
                return (
                  <li
                    key={o.type_id}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
                  >
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="font-semibold">{o.name}</p>
                      <p className="text-sm text-muted">
                        {[o.detail, `${o.sleeps} people`].filter(Boolean).join(", ")}
                      </p>
                      {roomFree && n > 0 && room.type === o.type_id ? (
                        <p className="text-sm font-semibold text-primary-dark">
                          Room {room.number}
                          <button
                            type="button"
                            onClick={() => setRoom(undefined)}
                            className="ml-1 inline-flex min-h-11 items-center px-2 font-semibold text-primary underline"
                          >
                            Any room
                          </button>
                        </p>
                      ) : null}
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums">{money(o.total_minor, currency)}</p>
                      <p
                        className={cn(
                          "text-sm",
                          o.free === 0 ? "font-semibold text-danger" : "text-muted",
                        )}
                      >
                        {o.free === 0 ? "Full" : `${o.free} free`}, for {stay}
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1">
                      <Button
                        variant="secondary"
                        size="icon"
                        aria-label={`One less ${o.name}`}
                        disabled={n === 0}
                        onClick={() => set(n - 1)}
                      >
                        <Minus aria-hidden="true" />
                      </Button>
                      <span
                        role="status"
                        aria-label={`${o.name} rooms chosen`}
                        className="w-9 text-center font-display text-lg font-bold tabular-nums"
                      >
                        {n}
                      </span>
                      <Button
                        variant="secondary"
                        size="icon"
                        aria-label={`One more ${o.name}`}
                        disabled={n >= o.free}
                        onClick={() => set(n + 1)}
                      >
                        <Plus aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </Lines>
          )}
        </Panel>
        <Panel id="guest" title="Guest">
          <div className="flex flex-col gap-4">
            <WhoPays
              payers={payers}
              company={company}
              onCompany={(c) => change(() => setCompany(c))}
              chosen={guest}
            />
            <div className="grid gap-4 md:grid-cols-2">
              <FormField name="source" label="How did they book?">
                <Select defaultValue="phone">
                  {DESK_SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {SOURCES[s]}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField name="arrives_at" label="Arrives at about">
                <Input type="time" />
              </FormField>
            </div>
            <FormField name="note" label="Note for the front desk">
              <Input placeholder="For example: needs a baby bed" maxLength={500} />
            </FormField>
          </div>
        </Panel>
      </div>
      <Panel id="sum" title="Booking" className="xl:sticky xl:top-20">
        <div className="flex flex-col gap-4">
          {chosen.length === 0 ? (
            <p className="text-[15px] text-ink-soft">Choose the rooms with the plus buttons.</p>
          ) : (
            <Facts
              rows={[
                ...chosen.map(({ offer, n }): [string, string] => [
                  `${n > 1 ? `${n} ` : ""}${offer.name}, ${stay}`,
                  money((offer.total_minor ?? 0) * n, currency),
                ]),
                [
                  "Total",
                  <span key="t" className="font-display text-xl font-bold" data-testid="total">
                    {money(total, currency)}
                  </span>,
                ],
              ]}
            />
          )}
          <p className="text-sm text-ink-soft">
            This price stays, also if the price list changes later.
            {payer?.room
              ? ` It goes on the invoice of ${payer.name}, not on the bill of the guest.`
              : ""}
          </p>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
            <input type="checkbox" name="hold" className="size-[22px] shrink-0 accent-primary" />
            Wait 48 hours for a deposit, then free the rooms
          </label>
          <SubmitButton
            variant="accent"
            className="w-full"
            disabled={picks.length === 0 || loading || failed}
          >
            <Check aria-hidden="true" />
            Save booking
          </SubmitButton>
        </div>
      </Panel>
    </ActionForm>
  );
}
