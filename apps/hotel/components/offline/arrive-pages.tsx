"use client";

import { longDay, money } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { Check, KeyRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { z } from "zod";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Back, Facts, Lines } from "@/components/bits";
import { StateButton } from "@/components/state-button";
import { clockTime, notReady } from "@/lib/board";
import { addDays, shortDay, stayWords } from "@/lib/days";
import { amountField, optionalText, requiredText } from "@corex/product/fields";
import { CURRENCY_NAMES, type Method } from "@/lib/money";
import { byNumber } from "@/lib/rooms";
import { optionalPhone, whole } from "@/lib/schemas";
import { Refused, useDesk, useWorkForm } from "./context";
import { TWO, receiptPage, walkInOf, GONE, useCleaning, NotHere } from "./parts";

export function OfflineCheckIn({ booking }: { booking: string }) {
  const { desk, go } = useDesk();
  const { setState } = useCleaning();
  const waiting = desk.rooms.filter((r) => r.next_booking === booking);
  const checkIn = useWorkForm(
    z.object({ room: z.uuid().optional() }),
    (d, now) => {
      const rooms = (now?.rooms ?? []).filter(
        (r) => r.next_booking === booking && (!d.room || r.id === d.room),
      );
      if (rooms.length === 0) throw new Refused(GONE);
      const wait = rooms.find((r) => notReady(r));
      if (wait) throw new Refused(`Room ${wait.number} is not ready: ${notReady(wait)}.`);
      return rooms.map((r) => ({
        kind: "check_in",
        data: { booking, stay: r.next_id ?? "", room: r.id },
      }));
    },
    () => go(`/bookings/${booking}?saved=in`),
  );
  const [first] = waiting;
  if (!first) return <NotHere />;
  const ready = waiting.filter((r) => !notReady(r));
  const all = ready.length === waiting.length;
  return (
    <>
      <Back href="/today">Front desk</Back>
      <PageHeader
        title={`Check in ${first.next_guest}`}
        description={`Booking ${first.next_number}, ${stayWords(first.next_from ?? "", first.next_until ?? "", first.next_day_use ?? false)}`}
      />
      <div className={TWO}>
        <Panel id="rooms" title={waiting.length === 1 ? "The room" : "The rooms"}>
          <Lines>
            {waiting.map((r) => {
              const why = notReady(r);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
                  <span className="w-14 font-display text-xl font-bold">{r.number}</span>
                  <span className="min-w-0 flex-1 basis-40 font-semibold">{r.type_name}</span>
                  <Badge variant={why ? "warning" : "brand"}>{why ?? "Ready"}</Badge>
                  {why && !r.stay_id ? (
                    <StateButton action={setState} room={r.id} state="clean" size="sm">
                      <Check aria-hidden="true" />
                      It is clean<span className="sr-only"> room {r.number}</span>
                    </StateButton>
                  ) : null}
                  {why && r.stay_id ? (
                    <Link
                      href={`/check-out/${r.stay_id}`}
                      className={buttonVariants({ variant: "secondary", size: "sm" })}
                    >
                      Check out {r.stay_guest}
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </Lines>
        </Panel>
        <Panel id="in" title="Give the key">
          <ActionForm action={checkIn} aria-label="Check in" resetOnSuccess={false}>
            {all ? null : (
              <p className="text-[15px] text-ink-soft">
                Check-in opens when the room is clean and empty. Another room needs the internet.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {all || ready.length === 0 ? (
                <SubmitButton variant="accent" disabled={!all}>
                  <KeyRound aria-hidden="true" />
                  Check in{waiting.length > 1 ? ` all ${waiting.length} rooms` : ""}
                </SubmitButton>
              ) : (
                ready.map((r) => (
                  <SubmitButton key={r.id} name="room" value={r.id}>
                    <KeyRound aria-hidden="true" />
                    Check in to room {r.number}
                  </SubmitButton>
                ))
              )}
            </div>
          </ActionForm>
        </Panel>
      </div>
    </>
  );
}

const guestFields = {
  name: requiredText("the name of the guest", 120),
  phone: optionalPhone,
  messages_ok: z.string().optional(),
  adults: whole("how many adults", 1, 200),
  children: whole("how many children", 0, 200),
};
const people = (
  <>
    <FormField name="adults" label="Adults">
      <Input type="number" min={1} max={200} defaultValue={1} inputMode="numeric" />
    </FormField>
    <FormField name="children" label="Children">
      <Input type="number" min={0} max={200} defaultValue={0} inputMode="numeric" />
    </FormField>
  </>
);
const guestInputs = (
  <>
    <FormField name="name" label="Name" required>
      <Input autoComplete="off" maxLength={120} />
    </FormField>
    <FormField name="phone" label="Phone or WhatsApp">
      <Input type="tel" autoComplete="off" />
    </FormField>
  </>
);

type Pays = Exclude<Method, "bank"> | "later";

export function OfflineWalkIn({ query }: { query: URLSearchParams }) {
  const { desk, now, go } = useDesk();
  const { copy, today } = desk;
  const [room, setRoom] = useState(query.get("room") ?? "");
  const [pays, setPays] = useState<Pays>("cash");
  const price = (type: string) => copy.types.find((t) => t.id === type)?.price ?? 0;
  const rooms = desk.kept.filter((r) => r.state === "clean").sort(byNumber);
  const chosen = rooms.find((r) => r.id === room) ?? null;
  const walkIn = useWorkForm(
    z.object({
      ...guestFields,
      room: z.uuid({ error: "Choose a room" }),
      pays: z.enum(["cash", "mobile_money", "later"]),
      amount: z.string().optional(),
      reference: optionalText,
    }),
    (d, state, receipt) => {
      const free = state?.kept.find((r) => r.id === d.room && r.state === "clean");
      if (!state || !free) throw new Refused("This room is no longer free. Choose another one.");
      const told = state.copy.types.find((t) => t.id === free.type_id)?.price ?? 0;
      const booking = crypto.randomUUID();
      const guest = {
        kind: "walk_in" as const,
        data: {
          booking,
          guest: crypto.randomUUID(),
          name: d.name,
          phone: d.phone,
          messages: d.messages_ok === "on",
          room: free.id,
          adults: d.adults,
          children: d.children,
          told,
        },
      };
      if (d.pays === "later") return [guest];
      const amount = amountField("Enter the amount").safeParse(d.amount ?? "");
      if (!amount.success) throw new Refused("Enter the amount", "amount");
      if (d.pays === "mobile_money" && !d.reference)
        throw new Refused("Enter the number of the message", "reference");
      return [
        guest,
        {
          kind: "payment",
          data: {
            booking,
            stay: null,
            receipt: receipt(),
            method: d.pays,
            currency: state.copy.currency,
            amount: amount.data,
            reference: d.pays === "cash" ? null : d.reference,
            rate: null,
          },
        },
      ];
    },
    (made) => go(receiptPage(made) ?? `/bookings/${walkInOf(made)}?saved=in`),
  );
  return (
    <>
      <Back href="/rooms">Room board</Back>
      <PageHeader
        title="Walk-in guest"
        description={`${longDay(today)}, ${clockTime(now, copy.timezone)}`}
      />
      <ActionForm action={walkIn} aria-label="Walk-in guest" resetOnSuccess={false} className={TWO}>
        <div className="flex min-w-0 flex-col gap-6">
          <Panel
            id="room"
            title="Room for tonight"
            caption="Kept for this computer. Nobody else can give them out"
          >
            {rooms.length === 0 ? (
              <p className="text-[15px] text-ink-soft">
                {copy.day === today
                  ? "No clean room is kept for this computer now. Any other room needs the internet."
                  : "The rooms were kept for one night, and that night is over. New ones are kept when the internet is back."}
              </p>
            ) : (
              <fieldset className="grid gap-3 md:grid-cols-2">
                <legend className="sr-only">Room</legend>
                {rooms.map((r) => (
                  <label
                    key={r.id}
                    className="flex min-h-20 cursor-pointer items-center gap-4 rounded-xl border-[1.5px] border-border-strong/40 bg-background px-4 hover:border-primary has-checked:border-primary has-checked:bg-tint has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
                  >
                    <input
                      type="radio"
                      name="room"
                      value={r.id}
                      checked={room === r.id}
                      onChange={() => setRoom(r.id)}
                      className="sr-only"
                    />
                    <span className="font-display text-2xl font-bold">{r.number}</span>
                    <span className="flex-1 text-[15px] text-ink-soft">{r.type_name}, clean</span>
                    <span className="font-bold tabular-nums">
                      {money(price(r.type_id), copy.currency)}
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            <p className="mt-4 text-sm text-ink-soft">
              One night. Make the stay longer when the internet is back.
            </p>
          </Panel>
          <Panel id="guest" title="Guest">
            <div className="grid grid-cols-2 gap-4 max-md:[&>*:nth-child(-n+2)]:col-span-2">
              {guestInputs}
              {people}
              <label className="col-span-2 flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
                <input
                  type="checkbox"
                  name="messages_ok"
                  className="size-[22px] shrink-0 accent-primary"
                />
                The guest agrees to receive messages about this stay
              </label>
            </div>
          </Panel>
        </div>
        <Panel id="pay" title="Payment">
          <div className="flex flex-col gap-4">
            {chosen ? (
              <Facts
                rows={[
                  ["Room", `${chosen.number}, ${chosen.type_name}`],
                  ["Night", shortDay(today)],
                  ["Price", money(price(chosen.type_id), copy.currency)],
                ]}
              />
            ) : (
              <p className="text-[15px] text-ink-soft">Choose a room first.</p>
            )}
            <FormField name="pays" label="Paid with">
              <Select value={pays} onChange={(e) => setPays(e.target.value as Pays)}>
                <option value="cash">Cash</option>
                <option value="mobile_money">Mobile money</option>
                <option value="later">Pays later</option>
              </Select>
            </FormField>
            {pays === "later" ? null : (
              <FormField
                name="amount"
                label={`Amount in ${CURRENCY_NAMES[copy.currency]}`}
                hint="The other currency: choose Pays later, then take the payment"
                required
              >
                <Input
                  key={room}
                  inputMode="decimal"
                  autoComplete="off"
                  defaultValue={chosen ? (price(chosen.type_id) / 100).toFixed(2) : ""}
                  className="text-lg font-bold"
                />
              </FormField>
            )}
            {pays === "mobile_money" ? (
              <FormField name="reference" label="Number in the money message" required>
                <Input autoComplete="off" autoCapitalize="characters" maxLength={60} />
              </FormField>
            ) : null}
            <SubmitButton variant="accent" className="w-full" disabled={!chosen}>
              <KeyRound aria-hidden="true" />
              Check in{pays === "later" ? "" : " and take the money"}
            </SubmitButton>
          </div>
        </Panel>
      </ActionForm>
    </>
  );
}

export function OfflineNewBooking() {
  const { desk, go } = useDesk();
  const { copy, today } = desk;
  const book = useWorkForm(
    z
      .object({
        ...guestFields,
        from: z.iso.date({ error: "Enter the day of arrival" }),
        until: z.iso.date({ error: "Enter the day of leaving" }),
        type: z.uuid({ error: "Choose a room" }),
      })
      .refine((d) => d.until > d.from, {
        path: ["until"],
        message: "The guest leaves after the day of arrival",
      }),
    ({ messages_ok, ...d }) => [
      {
        kind: "booking",
        data: {
          ...d,
          booking: crypto.randomUUID(),
          guest: crypto.randomUUID(),
          messages: messages_ok === "on",
        },
      },
    ],
    () => go("/rooms?saved=booking"),
  );
  return (
    <>
      <Back href="/rooms">Room board</Back>
      <PageHeader title="New booking" description="Written down now, confirmed later" />
      <ActionForm
        action={book}
        aria-label="New booking"
        resetOnSuccess={false}
        className="max-w-3xl gap-6"
      >
        <Alert tone="warning" className="w-full">
          <strong>Not confirmed yet.</strong> This computer cannot see if a room is free on these
          days. Tell the guest that you call back.
        </Alert>
        <Panel id="booking" title="Booking">
          <div className="grid grid-cols-2 gap-4 max-md:[&>*:nth-child(-n+2)]:col-span-2">
            {guestInputs}
            <FormField name="from" label="Arrives" required>
              <Input type="date" min={today} />
            </FormField>
            <FormField name="until" label="Leaves" required>
              <Input type="date" min={addDays(today, 1)} />
            </FormField>
            {people}
            <FormField name="type" label="Room" className="col-span-2" required>
              <Select>
                {copy.types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}, up to {t.sleeps}
                  </option>
                ))}
              </Select>
            </FormField>
            <label className="col-span-2 flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
              <input
                type="checkbox"
                name="messages_ok"
                className="size-[22px] shrink-0 accent-primary"
              />
              The guest agrees to receive messages about this stay
            </label>
          </div>
        </Panel>
        <SubmitButton variant="accent" className="self-start">
          Write it down
        </SubmitButton>
      </ActionForm>
    </>
  );
}
