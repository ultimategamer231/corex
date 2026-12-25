import { formatPhone, whatsappNumber } from "@corex/core/phone";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { Banknote, CalendarRange, KeyRound, Pencil, Phone, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormField } from "@/components/action-form";
import { BillFacts } from "@/components/bill-parts";
import { Back, Facts, Lines } from "@/components/bits";
import { FormDialog } from "@/components/form-dialog";
import { GuestLink } from "@/components/guest-link";
import { InvoiceLines, Payer } from "@/components/payer";
import { MessageButton } from "@/components/message-button";
import { MaySign } from "@/components/may-sign";
import { MoveDialog } from "@/components/move-dialog";
import { StateBadge } from "@/components/state-badge";
import { CheckOutLink } from "@/components/today-lists";
import { demoInstance } from "@/lib/demo";
import { must } from "@/lib/action";
import { bookingState, type Offer, SOURCES, type Source } from "@/lib/bookings";
import { getPayers } from "@/lib/company-data";
import { addDays, fullDay, nightWords, shortDay, stayWords } from "@/lib/days";
import { getFeatures } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { byNumber } from "@/lib/rooms";
import { getRules } from "@/lib/rules";
import { requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";
import {
  addRoom,
  cancelBooking,
  changeDates,
  markNoShow,
  saveDetails,
  saveRoomGuest,
} from "../actions";
import { sameGuest } from "../guest-actions";
import { allowLate } from "../../bills/actions";
import { getOffers } from "../offers";

export const metadata: Metadata = { title: "Booking" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> };

/** Runs of nights with the same price: "2 nights at US$45.00". */
function priceRuns(nights: { night: string; price_minor: number }[], currency: string) {
  const runs: { from: string; count: number; price: number }[] = [];
  for (const n of nights) {
    const last = runs.at(-1);
    if (last?.price === n.price_minor) last.count += 1;
    else runs.push({ from: n.night, count: 1, price: n.price_minor });
  }
  return runs.map((r) => `${nightWords(r.count)} at ${money(r.price, currency)}`).join(", ");
}

export default async function BookingPage({ params, searchParams }: Props) {
  const { supabase } = await requireRoles(DESK);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  must(await supabase.rpc("catch_up"));
  const [booking, bookingRooms, { baseCurrency, orgName, timezone }, today, types] =
    await Promise.all([
      supabase.from("booking_list").select("*").eq("id", id).maybeSingle().then(rows),
      supabase
        .from("booking_rooms")
        .select("*, rooms (number), booking_nights (night, price_minor)")
        .eq("booking_id", id)
        .order("from_date")
        .order("id")
        .order("night", { referencedTable: "booking_nights" })
        .then(rows),
      getSettings(),
      getToday(),
      supabase.from("room_types").select("id, name, active").order("price_minor").then(rows),
    ]);
  if (!booking) notFound();
  bookingRooms.sort((a, b) => a.from_date.localeCompare(b.from_date) || byNumber(a.rooms, b.rooms));
  const [{ on }, rules, guest, bill, sign, payers, firmLines] = await Promise.all([
    getFeatures(),
    getRules(),
    supabase.from("guests").select("*").eq("id", booking.guest_id).maybeSingle().then(rows),
    supabase.from("bill_list").select("*").eq("booking_id", id).maybeSingle().then(rows),
    supabase.from("bookings").select("may_sign").eq("id", id).maybeSingle().then(rows),
    getPayers(),
    // What the company of this guest pays, from its invoices.
    booking.company_id
      ? selectAll((from, to) =>
          supabase
            .from("bill_lines")
            .select("id, bill_id, what, amount_minor, night, day, reverses_id, created_by, kind")
            .eq("booking_id", id)
            .order("created_at")
            .order("night", { nullsFirst: true })
            .order("id")
            .range(from, to),
        )
      : [],
  ]);
  if (!guest) notFound();
  // Somebody who booked on the page is a new guest until the front desk has looked.
  const known =
    booking.source === "online" && guest.phone
      ? await supabase
          .from("guests")
          .select("id, name")
          .eq("phone", guest.phone)
          .neq("id", guest.id)
          .order("created_at")
          .order("id")
          .limit(3)
          .then(rows)
      : [];
  const state = bookingState(booking.status, booking.hold_until);
  const open = state === "booked" || state === "waiting" || state === "in";
  // What each open room could move to, for the nights that are still to come.
  const free = new Map<string, Offer[]>();
  await Promise.all(
    bookingRooms
      .filter((r) => r.status === "booked" || r.status === "in")
      .map(async (r) => {
        const from = r.status === "in" && today > r.from_date ? today : r.from_date;
        free.set(
          r.id,
          await getOffers(
            from,
            r.day_use ? from : r.until_date,
            r.day_use,
            booking.company_id ?? "",
          ),
        );
      }),
  );
  const typeName = (t: string) => types.find((x) => x.id === t)?.name ?? "";
  // The demo opens no phone and no WhatsApp: a made-up number can be somebody's real one.
  const demo = demoInstance() !== null;
  const whatsapp = demo ? null : whatsappNumber(guest.phone);
  const waitUntil = booking.hold_until
    ? new Intl.DateTimeFormat("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: timezone,
      }).format(new Date(booking.hold_until))
    : null;
  const bookedRooms = bookingRooms.filter((r) => r.status === "booked");
  const arriving = bookedRooms.some(
    (r) => r.from_date <= today && (r.day_use ? r.from_date === today : r.until_date > today),
  );
  const news = (await searchParams).new;
  const message =
    bookedRooms.length > 0
      ? booking.hold_until
        ? "deposit"
        : "confirmed"
      : booking.status === "out"
        ? "thanks"
        : null;
  return (
    <>
      <Back href="/bookings">Bookings</Back>
      <PageHeader
        title={booking.guest_name}
        description={`Booking ${booking.number}, ${stayWords(
          booking.from_date ?? "",
          booking.until_date ?? "",
          booking.day_use ?? false,
        )}`}
        actions={
          <>
            <StateBadge status={booking.status} holdUntil={booking.hold_until} />
            {arriving ? (
              <Link href={`/check-in/${id}`} className={buttonVariants({ variant: "accent" })}>
                <KeyRound aria-hidden="true" />
                Check in
              </Link>
            ) : null}
          </>
        }
      />
      {news ? (
        <Alert tone="success" className="mb-6 w-full">
          {news === "in" ? (
            <>
              {booking.guest_name} is checked in. {booking.rooms === 1 ? "Room" : "Rooms"}{" "}
              {booking.room_numbers}.
            </>
          ) : news === "out" ? (
            <>Checked out. The housekeeper has the room now.</>
          ) : (
            <>
              Saved. {booking.rooms === 1 ? "Room" : "Rooms"} {booking.room_numbers}{" "}
              {booking.rooms === 1 ? "is" : "are"} taken for {booking.guest_name}.
            </>
          )}
        </Alert>
      ) : null}
      {state === "waiting" && waitUntil ? (
        <Alert tone="warning" className="mb-6 w-full">
          Without the deposit the rooms are free again on {waitUntil}.
        </Alert>
      ) : null}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel id="rooms" title="Rooms">
            <Lines>
              {bookingRooms.map((r) => {
                const number = r.rooms.number;
                const nights = r.booking_nights;
                const sum = nights.reduce((t, n) => t + n.price_minor, 0);
                const offers = free.get(r.id) ?? [];
                const live = r.status === "booked" || r.status === "in";
                return (
                  <li key={r.id} className="flex flex-col gap-3 py-4">
                    <div className="flex flex-col justify-between gap-x-4 gap-y-1 md:flex-row">
                      <div className="min-w-0">
                        <h3 className="flex flex-wrap items-center gap-2 text-base font-bold">
                          Room {number}
                          {r.status === booking.status && !booking.hold_until ? null : (
                            <StateBadge status={r.status} holdUntil={booking.hold_until} />
                          )}
                        </h3>
                        <p className="text-[15px] text-ink-soft">
                          {typeName(r.type_id)}, {stayWords(r.from_date, r.until_date, r.day_use)}
                        </p>
                        {r.guest_name ? <p className="text-[15px]">For {r.guest_name}</p> : null}
                        {r.reason ? (
                          <p className="text-[15px] text-ink-soft">Why: {r.reason}</p>
                        ) : null}
                      </div>
                      <div className="shrink-0 md:text-right">
                        <p className="font-semibold tabular-nums">{money(sum, baseCurrency)}</p>
                        <p className="max-w-52 text-sm text-muted">
                          {r.day_use ? "Day use" : priceRuns(nights, baseCurrency)}
                        </p>
                      </div>
                    </div>
                    {live ? (
                      <div className="flex flex-wrap gap-2">
                        {r.status === "in" ? (
                          <CheckOutLink id={r.id} name={r.guest_name ?? booking.guest_name} />
                        ) : null}
                        {r.status === "in" && !r.day_use && r.until_date === today ? (
                          <ConfirmAction
                            action={allowLate}
                            fields={{ id: r.id }}
                            triggerLabel={
                              <>
                                Late check-out<span className="sr-only"> of room {number}</span>
                              </>
                            }
                            title={`Late check-out until ${rules.late_until.slice(0, 5)}?`}
                            description={`${rules.late_percent}% of the last night goes on the bill now.`}
                            confirmLabel="Put it on the bill"
                            variant="primary"
                          />
                        ) : null}
                        {r.day_use ? null : (
                          <FormDialog
                            size="sm"
                            trigger={
                              <>
                                <CalendarRange aria-hidden="true" />
                                Change days
                                <span className="sr-only">of room {number}</span>
                              </>
                            }
                            title={`Change the days of room ${number}`}
                            description="Nights that stay keep their price. New nights get the price of today."
                            action={changeDates}
                          >
                            <input type="hidden" name="id" value={r.id} />
                            <div className="grid gap-4 md:grid-cols-2">
                              <FormField
                                name="from"
                                label="Arrives"
                                required
                                hint={r.status === "in" ? "Already here" : undefined}
                              >
                                <Input
                                  type="date"
                                  min={r.status === "in" ? undefined : today}
                                  defaultValue={r.from_date}
                                  readOnly={r.status === "in"}
                                />
                              </FormField>
                              <FormField name="until" label="Leaves" required>
                                <Input
                                  type="date"
                                  min={r.status === "in" ? today : addDays(today, 1)}
                                  defaultValue={r.until_date}
                                />
                              </FormField>
                            </div>
                          </FormDialog>
                        )}
                        <MoveDialog
                          id={r.id}
                          number={number}
                          guest={r.guest_name ?? booking.guest_name}
                          offers={offers}
                          here={r.status === "in"}
                        />
                        <FormDialog
                          size="sm"
                          trigger={
                            <>
                              <Pencil aria-hidden="true" />
                              Who sleeps here
                              <span className="sr-only">in room {number}</span>
                            </>
                          }
                          title={`Who sleeps in room ${number}?`}
                          description="Only when it is not the guest of the booking."
                          action={saveRoomGuest}
                        >
                          <input type="hidden" name="id" value={r.id} />
                          <FormField name="name" label="Name">
                            <Input defaultValue={r.guest_name ?? ""} autoComplete="off" />
                          </FormField>
                        </FormDialog>
                        {r.status === "booked" && bookedRooms.length > 1 ? (
                          <ConfirmAction
                            action={cancelBooking}
                            fields={{ id, room: r.id }}
                            triggerLabel={
                              <>
                                Cancel this room<span className="sr-only"> {number}</span>
                              </>
                            }
                            title={`Cancel room ${number}?`}
                            description="The other rooms of this booking stay."
                            reasonLabel="Why?"
                            confirmLabel="Cancel this room"
                          />
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </Lines>
          </Panel>
          {open ? (
            <div className="flex flex-wrap gap-2">
              <FormDialog
                trigger={
                  <>
                    <Plus aria-hidden="true" />
                    Add a room
                  </>
                }
                title="Add a room"
                description="At the price of today."
                action={addRoom}
                submit="Add the room"
              >
                <input type="hidden" name="id" value={id} />
                <FormField name="type" label="Room type" required>
                  <Select defaultValue={bookingRooms[0]?.type_id}>
                    {types
                      .filter((t) => t.active)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                  </Select>
                </FormField>
                <div className="grid gap-4 md:grid-cols-2">
                  <FormField name="from" label="Arrives" required>
                    <Input
                      type="date"
                      min={today}
                      defaultValue={
                        (booking.from_date ?? today) > today ? (booking.from_date ?? today) : today
                      }
                    />
                  </FormField>
                  <FormField name="until" label="Leaves" required>
                    <Input
                      type="date"
                      min={addDays(today, 1)}
                      defaultValue={booking.until_date ?? undefined}
                    />
                  </FormField>
                </div>
                <FormField name="name" label="Who sleeps there" hint="Leave empty if not known yet">
                  <Input autoComplete="off" />
                </FormField>
              </FormDialog>
              {bookedRooms.length > 0 ? (
                <ConfirmAction
                  action={cancelBooking}
                  fields={{ id }}
                  triggerSize="md"
                  triggerLabel="Cancel the booking"
                  title="Cancel the booking?"
                  description="All its rooms are free for others at once."
                  reasonLabel="Why?"
                  confirmLabel="Cancel the booking"
                />
              ) : null}
              {bookedRooms.some((r) => r.from_date <= today) ? (
                <ConfirmAction
                  action={markNoShow}
                  fields={{ id }}
                  triggerSize="md"
                  triggerLabel="The guest did not come"
                  title="The guest did not come?"
                  description="The coming nights are free for others at once."
                  confirmLabel="Did not come"
                />
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Panel
            id="guest"
            title="Guest"
            link={{ href: `/guests/${guest.id}`, label: "Open guest" }}
          >
            <div className="flex flex-col gap-3">
              <p className="font-semibold">{guest.name}</p>
              {guest.phone ? (
                <p className="text-[15px] text-ink-soft">{formatPhone(guest.phone)}</p>
              ) : (
                <p className="text-[15px] text-ink-soft">No phone number</p>
              )}
              {guest.note ? <p className="text-[15px]">{guest.note}</p> : null}
              {open && on.has("restaurant") ? (
                <MaySign booking={id} may={sign?.may_sign ?? false} />
              ) : null}
              {known.map((k) => (
                <div key={k.id} className="flex flex-col items-start gap-2 rounded-lg bg-tint p-3">
                  <p className="text-[15px]">
                    <Link
                      href={`/guests/${k.id}`}
                      className="font-semibold text-primary underline underline-offset-4"
                    >
                      {k.name}
                    </Link>{" "}
                    was here before with the same phone number.
                  </p>
                  <ConfirmAction
                    action={sameGuest}
                    fields={{ booking: id, guest: k.id }}
                    triggerLabel="It is the same guest"
                    title={`Is ${guest.name} the same guest as ${k.name}?`}
                    description={`The booking goes to ${k.name}, with the past stays. This cannot be undone.`}
                    confirmLabel="The same guest"
                    variant="primary"
                  />
                </div>
              ))}
              {guest.phone && !guest.messages_ok && (on.has("whatsapp") || on.has("sms")) ? (
                <p className="text-sm text-ink-soft">
                  Did not agree to messages. You can change that on the guest.
                </p>
              ) : null}
              {guest.phone || (open && on.has("online_booking")) ? (
                <div className="flex flex-wrap gap-2">
                  {message ? <MessageButton kind={message} about={id} /> : null}
                  {guest.phone && !demo ? (
                    <a
                      href={`tel:${guest.phone}`}
                      className={buttonVariants({ variant: "secondary", size: "sm" })}
                    >
                      <Phone aria-hidden="true" />
                      Call
                    </a>
                  ) : null}
                  {open && on.has("online_booking") ? (
                    <GuestLink
                      booking={id}
                      number={booking.number}
                      name={guest.name}
                      hotel={orgName}
                      whatsapp={on.has("whatsapp") && guest.messages_ok ? whatsapp : null}
                    />
                  ) : null}
                </div>
              ) : null}
            </div>
          </Panel>
          {bill ? (
            <Panel id="bill" title="Bill" link={{ href: `/bills/${bill.id}`, label: "Open bill" }}>
              <BillFacts bill={bill} />
              <Link
                href={`/bills/${bill.id}/pay`}
                className={buttonVariants({ variant: "secondary", className: "mt-4 w-full" })}
              >
                <Banknote aria-hidden="true" />
                {state === "booked" || state === "waiting" ? "Take a deposit" : "Take a payment"}
              </Link>
            </Panel>
          ) : null}
          {booking.company_id || (open && payers.length > 0) ? (
            <Panel
              id="payer"
              title="Who pays"
              link={
                booking.company_id && on.has("companies")
                  ? { href: `/companies/${booking.company_id}`, label: "Open company" }
                  : undefined
              }
            >
              <Payer
                booking={id}
                company={booking.company_id}
                name={booking.company_name}
                payers={payers}
                open={open}
              />
              <InvoiceLines lines={firmLines} currency={baseCurrency} open={open} />
            </Panel>
          ) : null}
          <Panel id="details" title="Details">
            <div className="flex flex-col gap-4">
              <Facts
                rows={[
                  ["Agreed price", money(booking.total_minor, baseCurrency)],
                  [
                    "Guests",
                    `${booking.adults} ${booking.adults === 1 ? "adult" : "adults"}${
                      booking.children
                        ? `, ${booking.children} ${booking.children === 1 ? "child" : "children"}`
                        : ""
                    }`,
                  ],
                  ["Arrives at about", booking.arrives_at?.slice(0, 5) ?? "Not known"],
                  ["Booked", SOURCES[booking.source as Source]],
                  ["Saved on", shortDay(booking.created_at.slice(0, 10))],
                ]}
              />
              {booking.note ? <p className="text-[15px]">{booking.note}</p> : null}
              {open ? (
                <FormDialog
                  size="sm"
                  className="self-start"
                  trigger={
                    <>
                      <Pencil aria-hidden="true" />
                      Change details
                    </>
                  }
                  title="Details of the booking"
                  description={fullDay(booking.from_date ?? today)}
                  action={saveDetails}
                >
                  <input type="hidden" name="id" value={id} />
                  <div className="grid grid-cols-2 gap-4">
                    <FormField name="adults" label="Adults">
                      <Input type="number" min={1} defaultValue={booking.adults} />
                    </FormField>
                    <FormField name="children" label="Children">
                      <Input type="number" min={0} defaultValue={booking.children} />
                    </FormField>
                  </div>
                  <FormField name="arrives_at" label="Arrives at about">
                    <Input type="time" defaultValue={booking.arrives_at?.slice(0, 5) ?? ""} />
                  </FormField>
                  <FormField name="note" label="Note for the front desk">
                    <Input defaultValue={booking.note ?? ""} maxLength={500} />
                  </FormField>
                </FormDialog>
              ) : null}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
