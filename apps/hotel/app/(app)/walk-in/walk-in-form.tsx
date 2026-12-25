"use client";

import { money } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { cn } from "@corex/ui/lib/utils";
import { KeyRound } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Facts } from "@/components/bits";
import { WhoPays } from "@/components/who-pays";
import { IdFields } from "@/components/id-fields";
import type { Offer } from "@/lib/bookings";
import type { Payer } from "@/lib/company-data";
import { addDays, nightsBetween, nightWords } from "@/lib/days";
import { walkIn } from "../bookings/actions";
import { getOffers } from "../bookings/offers";

/** A guest at the door: choose a clean room, write the name, give the key. */
export function WalkInForm({
  today,
  offers: first,
  currency,
  dayUseHours,
  askId,
  payers,
}: {
  today: string;
  offers: Offer[];
  currency: string;
  dayUseHours: number;
  askId: boolean;
  payers: readonly Payer[];
}) {
  const [id] = useState(() => crypto.randomUUID());
  const [until, setUntil] = useState(addDays(today, 1));
  const [dayUse, setDayUse] = useState(false);
  const [offers, setOffers] = useState(first);
  const [picked, setPicked] = useState<string[]>([]);
  const [company, setCompany] = useState("");
  const [failed, setFailed] = useState(false);
  const [loading, load] = useTransition();
  const [started, setStarted] = useState(false);
  const nights = nightsBetween(today, until);
  const valid = dayUse || nights > 0;

  useEffect(() => {
    if (!started || !valid) return;
    load(async () => {
      try {
        const next = await getOffers(today, dayUse ? today : until, dayUse, company);
        setFailed(false);
        setOffers(next);
        const free = new Set(next.flatMap((o) => o.rooms.map((r) => r.id)));
        setPicked((p) => p.filter((r) => free.has(r)));
      } catch {
        setFailed(true);
      }
    });
  }, [today, until, dayUse, company, valid, started]);

  const usable = valid && !failed ? offers.filter((o) => o.total_minor !== null) : [];
  const clean = usable
    .map((o) => ({ ...o, rooms: o.rooms.filter((r) => r.state === "clean") }))
    .filter((o) => o.rooms.length > 0);
  const waiting = usable.flatMap((o) => o.rooms).filter((r) => r.state !== "clean");
  const chosen = clean.flatMap((o) =>
    o.rooms.filter((r) => picked.includes(r.id)).map((r) => ({ ...r, offer: o })),
  );
  const total = chosen.reduce((sum, r) => sum + (r.offer.total_minor ?? 0), 0);
  const payer = payers.find((p) => p.id === company);
  return (
    <ActionForm
      action={walkIn}
      resetOnSuccess={false}
      aria-label="Walk-in guest"
      className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:[&>:is([role=alert],[role=status])]:col-span-2"
    >
      <input type="hidden" name="id" value={id} />
      <input
        type="hidden"
        name="rooms"
        value={JSON.stringify(chosen.map((r) => ({ type: r.offer.type_id, room: r.id })))}
      />
      <div className="flex min-w-0 flex-col gap-6">
        <Panel id="how" title="How long?">
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
              <FormField
                name="until"
                label="Leaves"
                className={cn("col-span-2 md:col-span-1", dayUse && "hidden")}
                hint={valid ? nightWords(nights) : undefined}
              >
                <Input
                  type="date"
                  min={addDays(today, 1)}
                  value={until}
                  onChange={(e) => {
                    setStarted(true);
                    setUntil(e.target.value);
                  }}
                />
              </FormField>
              <FormField name="adults" label="Adults">
                <Input type="number" min={1} max={200} defaultValue={1} inputMode="numeric" />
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
                onChange={(e) => {
                  setStarted(true);
                  setDayUse(e.target.checked);
                }}
                className="size-[22px] shrink-0 accent-primary"
              />
              Day use only, up to {dayUseHours} hours
            </label>
          </div>
        </Panel>
        <Panel id="room" title="Which room?" caption="Clean rooms that are free the whole time">
          {failed ? (
            <Alert tone="warning">
              The free rooms could not be loaded. Check the internet and change the days again.
            </Alert>
          ) : clean.length === 0 ? (
            <p className="text-[15px] text-ink-soft">No clean room is free the whole time.</p>
          ) : (
            <div className={cn("flex flex-col gap-5 transition-opacity", loading && "opacity-50")}>
              {clean.map((o) => (
                <fieldset key={o.type_id} className="flex flex-col gap-2.5">
                  <legend className="mb-2.5 flex w-full items-baseline justify-between gap-3">
                    <span className="font-semibold">{o.name}</span>
                    <span className="font-semibold tabular-nums">
                      {money(o.total_minor, currency)}
                    </span>
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {o.rooms.map((r) => {
                      const on = picked.includes(r.id);
                      return (
                        <label
                          key={r.id}
                          className={cn(
                            "inline-flex min-h-12 min-w-20 cursor-pointer items-center justify-center rounded-lg border-[1.5px] px-4 text-base font-bold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary",
                            on
                              ? "border-primary bg-primary text-white"
                              : "border-border-strong/60 bg-background hover:border-primary",
                          )}
                        >
                          <input
                            type="checkbox"
                            className="sr-only"
                            checked={on}
                            onChange={() =>
                              setPicked((p) => (on ? p.filter((x) => x !== r.id) : [...p, r.id]))
                            }
                          />
                          <span className="sr-only">Room </span>
                          {r.number}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          )}
          {waiting.length > 0 ? (
            <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
              <Badge variant="warning">To clean</Badge>
              {waiting.map((r) => r.number).join(", ")}. Free too, once the housekeeper is done.
            </p>
          ) : null}
        </Panel>
        <Panel id="guest" title="Guest">
          <div className="flex flex-col gap-4">
            <WhoPays
              payers={payers}
              company={company}
              onCompany={(c) => {
                setStarted(true);
                setCompany(c);
              }}
            />
            {askId ? <IdFields /> : null}
            <FormField name="note" label="Note for the front desk">
              <Input maxLength={500} />
            </FormField>
          </div>
        </Panel>
      </div>
      <Panel id="sum" title="Check in" className="xl:sticky xl:top-20">
        <div className="flex flex-col gap-4">
          {chosen.length === 0 ? (
            <p className="text-[15px] text-ink-soft">Choose a room first.</p>
          ) : (
            <Facts
              rows={[
                ...chosen.map((r): [string, string] => [
                  `Room ${r.number}, ${dayUse ? "day use" : nightWords(nights)}`,
                  money(r.offer.total_minor, currency),
                ]),
                [
                  "Total",
                  <span key="t" className="font-display text-xl font-bold">
                    {money(total, currency)}
                  </span>,
                ],
              ]}
            />
          )}
          {payer?.room ? (
            <p className="text-sm text-ink-soft">
              It goes on the invoice of {payer.name}, not on the bill of the guest.
            </p>
          ) : null}
          <SubmitButton
            variant="accent"
            className="w-full"
            disabled={chosen.length === 0 || loading || failed}
          >
            <KeyRound aria-hidden="true" />
            Check in now
          </SubmitButton>
        </div>
      </Panel>
    </ActionForm>
  );
}
