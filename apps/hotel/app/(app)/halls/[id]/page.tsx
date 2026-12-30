import { formatPhone } from "@corex/core/phone";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows, selectAll } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Banknote, BedDouble, Lock, Pencil, Plus, Printer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormField } from "@/components/action-form";
import { Back, Facts, Lines, Note } from "@/components/bits";
import { EventBadge } from "@/components/event-look";
import { FormDialog } from "@/components/form-dialog";
import { Cell, Head, HotelTable, Total } from "@/components/table";
import { MessageButton } from "@/components/message-button";
import { must } from "@/lib/action";
import { shortDay, stayWords } from "@/lib/days";
import { type EventState, inBillOrder, localTime, momentWords, whenWords } from "@/lib/events";
import { requireFeature } from "@/lib/feature-state";
import { balanceWords, methodName } from "@/lib/money";
import { getSettings } from "@/lib/org";
import { DESK, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";
import { addToEvent, cancelEvent, unlinkBooking } from "../actions";

export const metadata: Metadata = { title: "Event" };

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { supabase, member } = await requireRoles(DESK);
  await requireFeature("halls");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  must(await supabase.rpc("catch_up"));
  const [event, today, { timezone }] = await Promise.all([
    supabase.from("event_list").select("*").eq("id", id).maybeSingle().then(rows),
    getToday(),
    getSettings(),
  ]);
  if (!event) notFound();
  const bill = event.bill_id;
  const [lines, payments, bookings] = await Promise.all([
    selectAll((from, to) => {
      const query = supabase
        .from("bill_lines")
        .select("id, what, amount_minor, reverses_id, kind, bills (id, number, company_id)");
      return (bill ? query.or(`event_id.eq.${id},bill_id.eq.${bill}`) : query.eq("event_id", id))
        .order("created_at")
        .order("id")
        .range(from, to);
    }),
    bill
      ? supabase
          .from("bill_payments")
          .select("id, day, kind, method, amount_minor, currency, receipt, state, reverses_id")
          .eq("bill_id", bill)
          .order("taken_at")
          .order("id")
          .limit(1000)
          .then(rows)
      : [],
    supabase
      .from("bookings")
      .select("id")
      .eq("event_id", id)
      .limit(500)
      .then(rows)
      .then((list) =>
        list.length === 0
          ? []
          : supabase
              .from("booking_list")
              .select("*")
              .in(
                "id",
                list.map((b) => b.id),
              )
              .order("from_date")
              .order("number")
              .then(rows),
      ),
  ]);
  const c = event.currency ?? "USD";
  const state = event.state as EventState;
  const office = memberHas(member, OFFICE);
  const gone = new Set(lines.flatMap((l) => (l.reverses_id ? [l.id, l.reverses_id] : [])));
  const shown = inBillOrder(lines.filter((l) => !gone.has(l.id)));
  const undone = new Set(payments.flatMap((p) => (p.reverses_id ? [p.id, p.reverses_id] : [])));
  const paid = event.paid_minor ?? 0;
  const left = balanceWords((event.total_minor ?? 0) - paid);
  const starts = event.starts_at ?? "";
  const open = state !== "over" && state !== "cancelled";
  const firstDay = localTime(starts, timezone).day;
  const blocked = event.setup_from !== event.starts_at || event.clear_until !== event.ends_at;
  // An event of a company is on its invoice, usually on one.
  const invoices = [...new Map(shown.map((l) => [l.bills.id, l.bills])).values()].filter(
    (b) => b.company_id,
  );
  return (
    <>
      <Back href="/halls">Halls and events</Back>
      <PageHeader
        title={event.name}
        description={`${whenWords(starts, event.ends_at ?? "", timezone, today)}, ${event.hall_name}`}
        actions={
          <>
            {open ? (
              <Link
                href={`/halls/${id}/change`}
                className={buttonVariants({ variant: "secondary" })}
              >
                <Pencil aria-hidden="true" />
                Change
              </Link>
            ) : null}
            {bill && state !== "cancelled" ? (
              <Link href={`/bills/${bill}/pay`} className={buttonVariants({ variant: "accent" })}>
                <Banknote aria-hidden="true" />
                {paid === 0 && open ? "Take a deposit" : "Take a payment"}
              </Link>
            ) : null}
          </>
        }
      />
      <div className="mb-6 flex flex-col gap-3 empty:hidden">
        {(await searchParams).saved ? <Alert tone="success">Saved.</Alert> : null}
        {state === "waiting" && event.hold_until ? (
          <Alert tone="warning">
            Waits for the deposit until {momentWords(event.hold_until, timezone, new Date())}. Then the
            hall is free for somebody else.
          </Alert>
        ) : null}
        {state === "cancelled" ? (
          <Alert tone="danger">
            Cancelled. {event.reason}.
            {left.amount > 0 && paid > 0
              ? ` ${money(left.amount, c)} goes back to ${event.contact}. Ask for it on the bill.`
              : ""}
          </Alert>
        ) : null}
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel
            id="bill"
            title="Bill"
            caption={`The price agreed on ${shortDay(localTime(event.created_at ?? "", timezone).day)} stays`}
            link={
              bill
                ? { href: `/bills/${bill}`, label: "Open bill" }
                : invoices[0]
                  ? { href: `/bills/${invoices[0].id}`, label: "Open invoice" }
                  : undefined
            }
          >
            {shown.length === 0 ? (
              <p className="text-[15px] text-ink-soft">Nothing to pay.</p>
            ) : (
              <HotelTable label="Bill" bare>
                <Head columns={["What", { label: "Amount", right: true }]} />
                <tbody>
                  {shown.map((l) => (
                    <tr key={l.id}>
                      <Cell className="font-semibold">
                        {l.kind === "discount" ? "Discount: " : ""}
                        {l.what}
                      </Cell>
                      <Cell right>{money(l.amount_minor, c)}</Cell>
                    </tr>
                  ))}
                </tbody>
                <Total cells={["Total", money(event.total_minor, c)]} />
              </HotelTable>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              {state !== "cancelled" && (open || office) ? (
                <FormDialog
                  trigger={
                    <>
                      <Plus aria-hidden="true" />
                      Add to the bill
                    </>
                  }
                  size="sm"
                  title="Add to the bill"
                  description="Something for this event only, for example a tent or more chairs."
                  action={addToEvent}
                  submit="Add"
                >
                  <input type="hidden" name="id" value={id} />
                  <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
                    <FormField name="what" label="What is it?" required>
                      <Input maxLength={100} autoComplete="off" />
                    </FormField>
                    <FormField name="amount" label="Amount" required>
                      <Input inputMode="decimal" autoComplete="off" />
                    </FormField>
                  </div>
                </FormDialog>
              ) : null}
              {state !== "cancelled" ? (
                <a
                  href={`/halls/${id}/offer`}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  <Printer aria-hidden="true" />
                  Print the offer
                </a>
              ) : null}
              {open ? (
                <MessageButton kind="offer" about={id}>
                  Send the offer
                </MessageButton>
              ) : null}
            </div>
          </Panel>
          {bill ? (
            <Panel id="payments" title="Payments">
              {payments.length === 0 && left.amount === 0 ? (
                <p className="text-[15px] text-ink-soft">Nothing paid yet.</p>
              ) : (
                <HotelTable label="Payments" bare>
                  <Head columns={["When", "What", { label: "Amount", right: true }]} />
                  <tbody>
                    {payments
                      .filter((p) => !undone.has(p.id) && p.state !== "not_found")
                      .map((p) => (
                        <tr key={p.id}>
                          <Cell className="whitespace-nowrap">{shortDay(p.day)}</Cell>
                          <Cell>
                            <span className="font-semibold">
                              {p.kind === "refund" ? "Given back, " : ""}
                              {p.kind === "refund"
                                ? methodName(p.method).toLowerCase()
                                : methodName(p.method)}
                            </span>
                            <span className="block text-sm text-muted">
                              {p.state === "to_check"
                                ? "Still to check"
                                : p.receipt
                                  ? `Receipt ${p.receipt}`
                                  : ""}
                            </span>
                          </Cell>
                          <Cell right className="font-semibold">
                            {money(p.amount_minor, p.currency)}
                          </Cell>
                        </tr>
                      ))}
                    {left.amount > 0 ? (
                      <tr>
                        <Cell className="whitespace-nowrap">
                          {event.pay_by ? shortDay(event.pay_by) : ""}
                        </Cell>
                        <Cell className="font-semibold text-warning">{left.label}</Cell>
                        <Cell right className="font-bold text-warning">
                          {money(left.amount, c)}
                        </Cell>
                      </tr>
                    ) : null}
                  </tbody>
                </HotelTable>
              )}
            </Panel>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Panel id="event" title="Event">
            <Facts
              rows={[
                ["State", <EventBadge key="s" event={event} today={today} />],
                [
                  "Contact",
                  <Link
                    key="c"
                    href={`/guests/${event.guest_id}`}
                    className="inline-flex min-h-11 items-center text-primary underline"
                  >
                    {event.contact}
                  </Link>,
                ],
                ...(event.phone
                  ? ([["Phone", formatPhone(event.phone)]] as [string, string][])
                  : []),
                ...(event.company_name
                  ? ([["Company pays", event.company_name]] as [string, string][])
                  : []),
                ["Guests", `${event.people} people`],
                ...(event.tables ? ([["Tables", event.tables]] as [string, string][]) : []),
                ...(event.food_at
                  ? ([["Food at", event.food_at.slice(0, 5)]] as [string, string][])
                  : []),
                ...(event.note ? ([["Note", event.note]] as [string, string][]) : []),
                ["Number", event.number],
              ]}
            />
          </Panel>
          {bookings.length > 0 || open ? (
            <Panel id="rooms" title="Rooms for this event">
              {bookings.length === 0 ? (
                <p className="text-[15px] text-ink-soft">
                  None yet. Each booking has its own bill.
                </p>
              ) : (
                <Lines>
                  {bookings.map((b) => (
                    <li
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/bookings/${b.id}`}
                          className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                        >
                          {b.guest_name}
                        </Link>
                        <p className="text-sm text-ink-soft">
                          {b.rooms === 1 ? "Room" : "Rooms"} {b.room_numbers},{" "}
                          {stayWords(b.from_date ?? "", b.until_date ?? "", b.day_use ?? false)}
                        </p>
                      </div>
                      <ConfirmAction
                        action={unlinkBooking}
                        fields={{ id: b.id ?? "" }}
                        triggerVariant="ghost"
                        triggerLabel={
                          <>
                            Remove<span className="sr-only"> {b.number}</span>
                          </>
                        }
                        title="Not for this event?"
                        description="The booking stays as it is. It is only no longer shown here."
                        confirmLabel="Remove from the event"
                      />
                    </li>
                  ))}
                </Lines>
              )}
              {open && firstDay >= today ? (
                <Link
                  href={`/bookings/new?event=${id}&from=${firstDay}`}
                  className={buttonVariants({ variant: "secondary", className: "mt-4 w-full" })}
                >
                  <BedDouble aria-hidden="true" />
                  Book rooms
                </Link>
              ) : null}
            </Panel>
          ) : null}
          {blocked && open ? (
            <Note icon={<Lock />}>
              The hall is blocked from{" "}
              {whenWords(event.setup_from ?? "", event.clear_until ?? "", timezone)}. Nobody else
              can book it in that time.
            </Note>
          ) : null}
          {state === "booked" || state === "waiting" ? (
            paid !== 0 && !office ? (
              <p className="text-[15px] text-ink-soft">
                Money was paid, so only the Manager or the Owner can cancel this event.
              </p>
            ) : (
              <FormDialog
                trigger="Cancel the event"
                variant="ghost"
                className="self-start text-danger"
                title="Cancel the event?"
                description="The hall is free again, and nothing stays on the bill."
                action={cancelEvent}
                submit="Cancel the event"
              >
                <input type="hidden" name="id" value={id} />
                <FormField name="reason" label="Why?" required>
                  <Input maxLength={300} autoComplete="off" />
                </FormField>
                {paid > 0 ? (
                  <FormField
                    name="keep"
                    label="How much does the hotel keep?"
                    hint={`${money(paid, c)} was paid. The rest goes back, with a second person who approves it.`}
                  >
                    <Input inputMode="decimal" defaultValue="0" autoComplete="off" />
                  </FormField>
                ) : null}
              </FormDialog>
            )
          ) : null}
        </div>
      </div>
    </>
  );
}
