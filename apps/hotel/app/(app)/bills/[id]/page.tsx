import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows, selectAll } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { Banknote, FileText, Lock, Percent, Plus, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormField } from "@/components/action-form";
import { BillFacts, MoneyToCheck, RequestBadge } from "@/components/bill-parts";
import { Back, Lines, Note } from "@/components/bits";
import { FormDialog } from "@/components/form-dialog";
import { Cell, Head, HotelTable, WIDE } from "@/components/table";
import { MessageButton } from "@/components/message-button";
import { must } from "@/lib/action";
import { billWords, getBill } from "@/lib/bill";
import { monthEnd } from "@/lib/companies";
import { addDays, shortDay } from "@/lib/days";
import { CURRENCY_NAMES, methodName, METHODS, rateWords, requestKind } from "@/lib/money";
import { DESK, OFFICE, OWNER } from "@/lib/roles";
import { getRules } from "@/lib/rules";
import { memberHas, requireRoles } from "@/lib/session";
import { staffNames } from "@/lib/staff";
import { getToday } from "@/lib/today";
import { sendInvoice } from "../../companies/actions";
import { addExtra, askRefund, cancelLine, correctPayment, giveDiscount } from "../actions";

export const metadata: Metadata = { title: "Bill" };

export default async function BillPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string }>;
}) {
  const { supabase, member } = await requireRoles(DESK);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  must(await supabase.rpc("catch_up"));
  const [bill, lines, payments, requests, extras, rules, nameOf, today] = await Promise.all([
    getBill(id),
    selectAll((from, to) =>
      supabase
        .from("bill_lines")
        .select("*, booking_rooms (guest_name), bookings (guests (name))")
        .eq("bill_id", id)
        .order("created_at")
        .order("night", { nullsFirst: true })
        .order("id")
        .range(from, to),
    ),
    selectAll((from, to) =>
      supabase
        .from("bill_payments")
        .select("*")
        .eq("bill_id", id)
        .order("taken_at")
        .order("id")
        .range(from, to),
    ),
    supabase
      .from("requests")
      .select("id, kind, amount_minor, reason, state, asked_at, asked_by, decided_by, decided_note")
      .eq("bill_id", id)
      .order("asked_at", { ascending: false })
      .limit(50)
      .then(rows),
    supabase
      .from("extras")
      .select("id, name, price_minor")
      .eq("active", true)
      .order("name")
      .then(rows),
    getRules(),
    staffNames(supabase),
    getToday(),
  ]);
  if (!bill) notFound();
  const c = bill.currency;
  const office = memberHas(member, OFFICE);
  const takenBack = new Map(lines.filter((l) => l.reverses_id).map((l) => [l.reverses_id, l]));
  const corrected = new Map(payments.filter((p) => p.reverses_id).map((p) => [p.reverses_id, p]));
  const news = (await searchParams).paid;
  const paid = news ? payments.find((p) => p.receipt === news) : undefined;
  const mine = memberHas(member, OWNER)
    ? "You decide how much."
    : office
      ? `Up to ${rules.manager_discount_percent}% of the bill, with the discounts already on it. For more the Owner is asked.`
      : `Up to ${rules.front_discount_percent}% of the bill. For more the office is asked.`;
  // What the restaurant sold is put right in the restaurant until something is paid.
  const toCheck = payments.filter((p) => p.state === "to_check" && !p.part_of);
  const firm = bill.kind === "company";
  const over = firm ? bill.sent_at !== null : !["in", "booked"].includes(bill.status ?? "");
  return (
    <>
      {firm ? (
        <Back href={`/companies/${bill.company_id}`}>{bill.guest_name}</Back>
      ) : (
        <Back href={bill.event_id ? `/halls/${bill.event_id}` : "/bills"}>
          {bill.event_id ? bill.guest_name : "Bills"}
        </Back>
      )}
      <PageHeader
        title={firm ? `Invoice of ${bill.detail}` : `Bill of ${bill.guest_name}`}
        description={firm ? `${bill.number}, ${bill.guest_name}` : billWords(bill)}
        actions={
          <>
            <a
              href={`/bills/${id}/pdf`}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "secondary" })}
            >
              <FileText aria-hidden="true" />
              {firm ? "Print the invoice" : "Print the bill"}
            </a>
            {firm && (bill.sent_at || monthEnd(bill.month ?? today) < today) ? (
              <MessageButton kind="invoice" about={id} size="md" />
            ) : null}
            <Link
              href={firm ? `/companies/${bill.company_id}/pay` : `/bills/${id}/pay`}
              className={buttonVariants({ variant: "accent" })}
            >
              <Banknote aria-hidden="true" />
              Take a payment
            </Link>
          </>
        }
      />
      {paid ? (
        <Alert tone="success" className="mb-6 w-full">
          {money(paid.amount_minor, paid.currency)}{" "}
          {paid.state === "to_check" ? "written down. It counts when it is found." : "received."}{" "}
          <a
            href={`/bills/${id}/receipt/${paid.id}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center font-semibold underline"
          >
            Print receipt {paid.receipt}
          </a>{" "}
          {paid.state === "counted" ? (
            <MessageButton kind="receipt" about={paid.id}>
              Send it
            </MessageButton>
          ) : null}
        </Alert>
      ) : null}
      {bill.left_open_reason && (bill.balance_minor ?? 0) > 0 ? (
        <Alert tone="warning" className="mb-6 w-full">
          Left without paying everything. {nameOf(bill.left_open_by)} wrote: &quot;
          {bill.left_open_reason}&quot;. Pays by {shortDay(bill.pay_by ?? "")}.
        </Alert>
      ) : null}
      {firm && !bill.sent_at ? (
        <Alert tone="info" className="mb-6 w-full">
          {monthEnd(bill.month ?? today) < today ? (
            <span className="flex flex-wrap items-center justify-between gap-3">
              The month is over. Send the invoice to {bill.guest_name}, then write it down here.
              {office ? (
                <ConfirmAction
                  action={sendInvoice}
                  fields={{ id }}
                  triggerLabel="It is sent"
                  title={`Is the invoice of ${bill.detail} sent?`}
                  description="Nothing new goes on it from then on, and the days to pay start today."
                  confirmLabel="It is sent"
                  variant="primary"
                />
              ) : null}
            </span>
          ) : (
            `The month is still running. The invoice is ready on ${shortDay(addDays(monthEnd(bill.month ?? today), 1))}.`
          )}
        </Alert>
      ) : null}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel id="lines" title={firm ? "On the invoice" : "On the bill"}>
            {lines.length === 0 ? (
              <p className="text-[15px] text-ink-soft">
                Nothing yet. The first night is added at check-in.
              </p>
            ) : (
              <HotelTable label="On the bill" bare>
                <Head
                  columns={[
                    { label: "Day", wide: true },
                    "What",
                    { label: "Amount", right: true },
                    { label: "Actions", hidden: true },
                  ]}
                />
                <tbody>
                  {lines.map((l) => {
                    const back = takenBack.get(l.id);
                    return (
                      <tr
                        key={l.id}
                        className={back || l.reverses_id ? "text-ink-soft" : undefined}
                      >
                        <Cell className={`whitespace-nowrap ${WIDE}`}>
                          {shortDay(l.night ?? l.day)}
                        </Cell>
                        <Cell className="md:min-w-44">
                          <span className="font-semibold">
                            {l.reverses_id
                              ? "Taken back: "
                              : l.kind === "discount"
                                ? "Discount: "
                                : ""}
                            {l.what}
                          </span>
                          <span className="block text-sm text-muted">
                            <span className="md:hidden">{shortDay(l.night ?? l.day)}. </span>
                            {l.bookings
                              ? `${l.booking_rooms?.guest_name ?? l.bookings.guests.name}. `
                              : ""}
                            {l.reason ? `${l.reason}. ` : ""}
                            {l.kind === "night" && !l.reverses_id
                              ? "Added by itself"
                              : nameOf(l.created_by)}
                            {back ? ", taken back below" : ""}
                          </span>
                        </Cell>
                        <Cell right className="font-semibold whitespace-nowrap">
                          {money(l.amount_minor, c)}
                        </Cell>
                        <Cell className="text-right">
                          {back || l.reverses_id ? null : (
                            <ConfirmAction
                              action={cancelLine}
                              fields={{ id: l.id }}
                              triggerVariant="ghost"
                              triggerLabel={
                                <>
                                  Take back<span className="sr-only"> {l.what}</span>
                                </>
                              }
                              title={`Take back "${l.what}"?`}
                              description="A second line takes it off the bill, and both stay. When it needs a second person, the office is asked."
                              reasonLabel="Why?"
                              confirmLabel="Take back"
                            />
                          )}
                        </Cell>
                      </tr>
                    );
                  })}
                </tbody>
              </HotelTable>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              {/* An event has its own button, on its page. */}
              {bill.event_id || (over && !office) || (firm && (over || !office)) ? null : (
                <FormDialog
                  trigger={
                    <>
                      <Plus aria-hidden="true" />
                      Add to the bill
                    </>
                  }
                  size="sm"
                  title="Add to the bill"
                  description="Choose from the list, or write down something else with its amount."
                  action={addExtra}
                  submit="Add"
                >
                  <input type="hidden" name="bill" value={id} />
                  <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
                    <FormField name="extra" label="From the list">
                      <Select defaultValue={extras[0]?.id ?? ""}>
                        {extras.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}, {money(e.price_minor, c)}
                          </option>
                        ))}
                        <option value="">Something else</option>
                      </Select>
                    </FormField>
                    <FormField name="count" label="How many">
                      <Input type="number" inputMode="numeric" min={1} max={999} defaultValue={1} />
                    </FormField>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
                    <FormField name="what" label="Something else">
                      <Input maxLength={100} autoComplete="off" />
                    </FormField>
                    <FormField name="amount" label="Amount">
                      <Input inputMode="decimal" autoComplete="off" />
                    </FormField>
                  </div>
                </FormDialog>
              )}
              {lines.length > 0 && (!firm || office) ? (
                <FormDialog
                  trigger={
                    <>
                      <Percent aria-hidden="true" />
                      Discount
                    </>
                  }
                  size="sm"
                  title="Give a discount"
                  description={mine}
                  action={giveDiscount}
                  submit="Give the discount"
                >
                  <input type="hidden" name="bill" value={id} />
                  <FormField
                    name="amount"
                    label={`Amount in ${CURRENCY_NAMES[c as "USD"]}`}
                    required
                  >
                    <Input inputMode="decimal" autoComplete="off" />
                  </FormField>
                  <FormField
                    name="reason"
                    label="Why?"
                    hint={firm ? "The company reads this" : "The guest reads this"}
                    required
                  >
                    <Input maxLength={200} autoComplete="off" />
                  </FormField>
                </FormDialog>
              ) : null}
              {(bill.paid_minor ?? 0) > 0 ? (
                <FormDialog
                  trigger={
                    <>
                      <Undo2 aria-hidden="true" />
                      Give money back
                    </>
                  }
                  size="sm"
                  title="Give money back"
                  description="You ask, and somebody else approves. Then the money can go back."
                  action={askRefund}
                  submit="Ask for it"
                >
                  <input type="hidden" name="bill" value={id} />
                  <FormField
                    name="amount"
                    label={`Amount in ${CURRENCY_NAMES[c as "USD"]}`}
                    hint={`${firm ? "The company" : "The guest"} has paid ${money(bill.paid_minor, c)}`}
                    required
                  >
                    <Input
                      inputMode="decimal"
                      autoComplete="off"
                      defaultValue={
                        (bill.balance_minor ?? 0) < 0
                          ? String(-(bill.balance_minor ?? 0) / 100)
                          : ""
                      }
                    />
                  </FormField>
                  <div className="grid grid-cols-2 gap-4">
                    <FormField name="method" label="How">
                      <Select defaultValue="cash">
                        {Object.entries(METHODS).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                    <FormField name="currency" label="In">
                      <Select defaultValue={c}>
                        {Object.entries(CURRENCY_NAMES).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                  </div>
                  <FormField name="reason" label="Why?" required>
                    <Input maxLength={300} autoComplete="off" />
                  </FormField>
                </FormDialog>
              ) : null}
            </div>
          </Panel>
          <Panel id="payments" title="Payments">
            {payments.length === 0 ? (
              <p className="text-[15px] text-ink-soft">Nothing paid yet.</p>
            ) : (
              <HotelTable label="Payments" bare>
                <Head
                  columns={[
                    { label: "Day", wide: true },
                    "How",
                    { label: "Receipt", wide: true },
                    { label: "Amount", right: true },
                    { label: "Actions", hidden: true },
                  ]}
                />
                <tbody>
                  {payments.map((p) => (
                    <tr
                      key={p.id}
                      className={
                        p.state === "not_found" || corrected.has(p.id) ? "text-ink-soft" : undefined
                      }
                    >
                      <Cell className={`whitespace-nowrap ${WIDE}`}>{shortDay(p.day)}</Cell>
                      <Cell className="md:min-w-44">
                        <span className="font-semibold">
                          {p.kind === "refund"
                            ? "Given back, "
                            : p.kind === "correction"
                              ? "Taken back, "
                              : ""}
                          {p.kind === "payment"
                            ? methodName(p.method)
                            : methodName(p.method).toLowerCase()}
                        </span>{" "}
                        {p.state === "to_check" ? <Badge variant="warning">To check</Badge> : null}
                        {p.state === "not_found" ? <Badge variant="danger">Not found</Badge> : null}
                        {corrected.has(p.id) ? <Badge>Taken back</Badge> : null}
                        <span className="block text-sm text-muted">
                          <span className="md:hidden">{shortDay(p.day)}. </span>
                          {p.reason
                            ? `${p.reason}. `
                            : p.reference
                              ? `Number ${p.reference}. `
                              : ""}
                          {nameOf(p.taken_by)}
                        </span>
                        <a
                          href={`/bills/${id}/receipt/${p.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-11 items-center font-semibold text-primary md:hidden"
                        >
                          Receipt {p.receipt}
                        </a>
                      </Cell>
                      <Cell className={WIDE}>
                        <a
                          href={`/bills/${id}/receipt/${p.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-11 min-w-14 items-center font-semibold text-primary underline-offset-4 hover:underline"
                        >
                          {p.receipt}
                        </a>
                      </Cell>
                      <Cell right className="md:whitespace-nowrap">
                        <span className="font-semibold whitespace-nowrap">
                          {money(p.amount_minor, p.currency)}
                        </span>
                        {p.lrd_per_usd ? (
                          <span className="block text-sm text-muted">
                            {money(p.counts_minor, c)}, {rateWords(p.lrd_per_usd)}
                          </span>
                        ) : null}
                      </Cell>
                      <Cell className="text-right">
                        {office &&
                        p.kind === "payment" &&
                        p.state === "counted" &&
                        !corrected.has(p.id) &&
                        p.taken_by !== member.userId ? (
                          <ConfirmAction
                            action={correctPayment}
                            fields={{ id: p.id }}
                            triggerVariant="ghost"
                            triggerLabel={
                              <>
                                Take back<span className="sr-only"> payment {p.receipt}</span>
                              </>
                            }
                            title={`Take back payment ${p.receipt}?`}
                            description="Only when it was written down wrong. Money that goes back to the guest is a refund."
                            reasonLabel="What was wrong?"
                            confirmLabel="Take back"
                          />
                        ) : null}
                      </Cell>
                    </tr>
                  ))}
                </tbody>
              </HotelTable>
            )}
          </Panel>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Panel
            id="sum"
            title="Together"
            link={
              bill.booking_id
                ? { href: `/bookings/${bill.booking_id}`, label: "Open booking" }
                : undefined
            }
          >
            <BillFacts bill={bill} />
            {bill.sent_at ? (
              <p className="mt-3 text-[15px] text-ink-soft">
                Sent on {shortDay(bill.sent_at.slice(0, 10))} by {nameOf(bill.sent_by)}. The company
                pays until {shortDay(bill.due ?? today)}.
              </p>
            ) : null}
          </Panel>
          {toCheck.length > 0 ? (
            <Panel id="check" title="Look for this money">
              <MoneyToCheck payments={toCheck} guestOf={() => bill.guest_name} />
            </Panel>
          ) : null}
          {requests.length > 0 ? (
            <Panel
              id="asked"
              title="Asked"
              link={office ? { href: "/refunds", label: "Decide" } : undefined}
            >
              <Lines>
                {requests.map((r) => (
                  <li key={r.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {requestKind(r.kind)}, {money(r.amount_minor, c)}
                      </p>
                      <p className="text-sm wrap-anywhere text-ink-soft">
                        {r.reason}. {nameOf(r.asked_by)}
                        {r.decided_note ? `. Answer: ${r.decided_note}` : ""}
                      </p>
                    </div>
                    <RequestBadge state={r.state} />
                  </li>
                ))}
              </Lines>
            </Panel>
          ) : null}
          <Note icon={<Lock />}>
            Nothing on a bill can be deleted. A mistake is taken back with a reason, and both lines
            stay.
          </Note>
        </div>
      </div>
    </>
  );
}
