import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Alert } from "@corex/ui/components/alert";
import { Panel } from "@corex/ui/components/dashboard";
import { PageHeader } from "@corex/ui/components/page-header";
import { Check, CircleDashed, Printer } from "lucide-react";
import { Select } from "@corex/ui/components/select";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { formatDateTime } from "@corex/core/dates";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { PaymentForm } from "@/components/payment-form";
import { RefundForm } from "@/components/refund-form";
import { METHODS, PAYERS, receiptNo } from "@/lib/clinic";
import { money, personName } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { invoiceStatus } from "@corex/product/invoices";
import { getSettings } from "@/lib/org";
import { rows } from "@corex/product/queries";
import { patientDeposits } from "@/lib/deposits";
import { putDepositOnBill } from "../../deposits/actions";
import { ADMIN, BILL_VIEW, BILLING } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import {
  addService,
  askPaymentCancel,
  giveDiscount,
  issueBill,
  removeLine,
  voidBill,
  withdrawRefund,
} from "../actions";

export const metadata: Metadata = { title: "Bill" };

const link = "inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ receipt?: string }>;
};

/** A bill: what is on it, what was done, and the money. The Admin looks, and gives discounts. */
export default async function BillPage({ params, searchParams }: Props) {
  const { supabase, member } = await requireRoles(BILL_VIEW);
  const cashier = memberHas(member, BILLING);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { receipt } = await searchParams;
  const settings = await getSettings();
  const tz = settings.timezone;
  const bill = await supabase
    .from("invoices")
    .select(
      "id, number, party_type, party_id, currency, status, issue_date, payer_type, payer_name, encounter_id, notes",
    )
    .eq("id", id)
    .eq("party_type", "patient")
    .maybeSingle()
    .then(rows);
  if (!bill) notFound();
  const c = bill.currency;
  const [
    lines,
    balance,
    patient,
    payments,
    services,
    visit,
    reductions,
    refunds,
    charges,
    refundable,
  ] = await Promise.all([
    supabase
      .from("invoice_lines")
      .select("id, description, quantity, unit_amount_minor, amount_minor")
      .eq("invoice_id", id)
      .order("created_at")
      .order("id")
      .then(rows),
    supabase
      .from("invoice_balances")
      .select("total_minor, paid_minor")
      .eq("invoice_id", id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("patients")
      .select("id, patient_number, first_name, middle_name, last_name")
      .eq("id", bill.party_id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("payments")
      .select(
        "id, amount_minor, method, reference, received_at, status, void_reason, receipts(id, number), receipt_payments(receipts(id, number))",
      )
      .eq("invoice_id", id)
      .order("received_at")
      .order("id")
      .then(rows),
    supabase
      .from("services")
      .select("id, name, code, price_minor")
      .eq("currency", c)
      .eq("active", true)
      // Nights in a ward are counted by the system, never added by hand.
      .neq("kind", "night")
      .order("name")
      .then(rows),
    bill.encounter_id
      ? supabase
          .from("encounters")
          .select("opened_at")
          .eq("id", bill.encounter_id)
          .maybeSingle()
          .then(rows)
      : Promise.resolve(null),
    supabase
      .from("bill_reductions")
      .select("id, kind, invoice_line_id, amount_minor, reason")
      .eq("invoice_id", id)
      .order("created_at")
      .then(rows),
    supabase
      .from("refunds")
      .select("id, kind, invoice_line_id, payment_id, amount_minor, reason")
      .eq("invoice_id", id)
      .eq("status", "waiting")
      .order("asked_at")
      .then(rows),
    supabase
      .from("charges")
      .select("invoice_line_id, source, done_at, plan_id")
      .eq("invoice_id", id)
      .then(rows),
    supabase.rpc("refundable_lines", { p_invoice_id: id }).then(rows),
  ]);
  const total = Number(balance?.total_minor ?? 0);
  const paid = Number(balance?.paid_minor ?? 0);
  const due = total - paid;
  const draft = bill.status === "draft";
  const s = invoiceStatus(bill.status);
  const plan = charges.find((x) => x.plan_id)?.plan_id;
  const care = new Map(charges.map((x) => [x.invoice_line_id, x]));
  const lineName = new Map(lines.map((l) => [l.id, l.description]));
  const receiptOf = (p: (typeof payments)[number]) => p.receipts ?? p.receipt_payments?.receipts;
  const justPaid = payments.map(receiptOf).find((r) => r && r.id === receipt);
  const canComeOff = refundable
    .filter((l) => Number(l.left_minor) > 0 && !l.waiting)
    .map((l) => ({
      id: l.line_id,
      description: l.description,
      left: Number(l.left_minor),
      done: Boolean(l.done),
    }));
  const payable = ["issued", "partially_paid"].includes(bill.status) && due > 0;
  const deposits =
    payable && cashier && bill.party_type === "patient"
      ? await patientDeposits(supabase, bill.party_id, c)
      : { ready: [], waiting: 0 };
  const payer = `${PAYERS[bill.payer_type as keyof typeof PAYERS] ?? bill.payer_type}${bill.payer_name ? `: ${bill.payer_name}` : ""}`;

  const side = !draft && bill.status !== "void";

  return (
    <>
      <PageHeader
        title={bill.number ? `Bill No. ${bill.number}` : "Draft bill"}
        description={`${patient ? `${personName(patient)} (${patient.patient_number})` : ""} · ${c} · ${payer}${visit ? ` · visit ${formatDateTime(visit.opened_at, tz)}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={s.variant}>{s.label}</Badge>
            {bill.number ? (
              <a
                className={buttonVariants({ variant: "secondary", size: "sm" })}
                href={`/billing/${id}/pdf`}
              >
                <Printer aria-hidden="true" />
                Print the bill
              </a>
            ) : null}
            {plan ? (
              <Link
                className={buttonVariants({ variant: "secondary", size: "sm" })}
                href={`/plans/${plan}`}
              >
                Treatment plan
              </Link>
            ) : null}
            {patient ? (
              <Link
                className={buttonVariants({ variant: "secondary", size: "sm" })}
                href={`/patients/${patient.id}`}
              >
                Patient
              </Link>
            ) : null}
          </div>
        }
      />
      {justPaid ? (
        <Alert tone="success" className="mb-6">
          <span className="flex flex-wrap items-center justify-between gap-3">
            <span>Payment recorded. Receipt {receiptNo(justPaid.number)} is ready.</span>
            <a
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              href={`/billing/receipts/${justPaid.id}/pdf`}
              target="_blank"
              rel="noreferrer"
            >
              <Printer aria-hidden="true" />
              Print the receipt
              <span className="sr-only"> (opens a new tab)</span>
            </a>
          </span>
        </Alert>
      ) : null}
      <div
        className={cn(
          "grid items-start gap-6",
          side && "xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,1fr)]",
        )}
      >
        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="The bill" id="lines">
            {lines.length === 0 ? (
              <p className="text-muted">No services yet. Add what the patient received below.</p>
            ) : (
              <TableScroll label="Bill lines">
                <Table>
                  <thead>
                    <tr>
                      <Th>Service</Th>
                      <Th className="hidden text-right sm:table-cell">Quantity</Th>
                      <Th className="hidden text-right sm:table-cell">Price</Th>
                      <Th className="text-right">Amount</Th>
                      {draft ? (
                        <Th>
                          <span className="sr-only">Remove</span>
                        </Th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => {
                      const charge = care.get(l.id);
                      return (
                        <tr key={l.id}>
                          <Td>
                            <p>{l.description}</p>
                            {Number(l.quantity) === 1 ? null : (
                              <p className="text-sm text-muted sm:hidden">
                                {Number(l.quantity)} times {money(l.unit_amount_minor, c)}
                              </p>
                            )}
                            {charge && charge.source !== "plan_part" ? (
                              <Badge variant={charge.done_at ? "brand" : "neutral"}>
                                {charge.done_at ? (
                                  <Check aria-hidden="true" className="size-3.5" />
                                ) : (
                                  <CircleDashed aria-hidden="true" className="size-3.5" />
                                )}
                                {charge.source === "product" || charge.source === "medicine"
                                  ? charge.done_at
                                    ? "Given"
                                    : "Not given yet"
                                  : charge.done_at
                                    ? "Done"
                                    : "Not done yet"}
                              </Badge>
                            ) : null}
                          </Td>
                          <Td className="hidden text-right sm:table-cell">{Number(l.quantity)}</Td>
                          <Td className="hidden text-right whitespace-nowrap sm:table-cell">
                            {money(l.unit_amount_minor, c)}
                          </Td>
                          <Td className="text-right whitespace-nowrap">
                            {money(l.amount_minor, c)}
                          </Td>
                          {draft ? (
                            <Td className="text-right">
                              <ConfirmAction
                                action={removeLine}
                                fields={{ id: l.id }}
                                triggerLabel={`Remove ${l.description}`}
                                title="Remove this service?"
                                description={l.description}
                                confirmLabel="Remove"
                              />
                            </Td>
                          ) : null}
                        </tr>
                      );
                    })}
                    {reductions.map((r) => (
                      <tr key={r.id}>
                        <Td>
                          <p>
                            {r.kind === "discount"
                              ? "Discount"
                              : `Not given: ${lineName.get(r.invoice_line_id ?? "") ?? ""}`}
                          </p>
                          <p className="text-sm text-muted">{r.reason}</p>
                        </Td>
                        <Td className="hidden sm:table-cell" />
                        <Td className="hidden sm:table-cell" />
                        <Td className="text-right whitespace-nowrap">
                          {money(-Number(r.amount_minor), c)}
                        </Td>
                      </tr>
                    ))}
                    <tr className="bg-tint font-bold">
                      <Td>Total</Td>
                      <Td className="hidden sm:table-cell" />
                      <Td className="hidden sm:table-cell" />
                      <Td className="text-right whitespace-nowrap">{money(total, c)}</Td>
                      {draft ? <Td /> : null}
                    </tr>
                    {draft ? null : (
                      <>
                        <tr>
                          <Td>Paid</Td>
                          <Td className="hidden sm:table-cell" />
                          <Td className="hidden sm:table-cell" />
                          <Td className="text-right whitespace-nowrap">{money(paid, c)}</Td>
                        </tr>
                        <tr className="font-bold">
                          <Td>Balance due</Td>
                          <Td className="hidden sm:table-cell" />
                          <Td className="hidden sm:table-cell" />
                          <Td className="text-right whitespace-nowrap">
                            {money(bill.status === "void" ? 0 : due, c)}
                          </Td>
                        </tr>
                      </>
                    )}
                  </tbody>
                </Table>
              </TableScroll>
            )}
            {draft && cashier ? (
              <div className="flex flex-col gap-4">
                {services.length === 0 ? (
                  <p className="text-muted">
                    No {c} services in the price list. Ask the Admin to add them.
                  </p>
                ) : (
                  <ActionForm
                    action={addService}
                    aria-label="Add a service"
                    className="flex max-w-3xl flex-row flex-wrap items-end gap-4"
                  >
                    <input type="hidden" name="invoice_id" value={id} />
                    <FormField
                      name="service_id"
                      label="Service"
                      required
                      className="w-80 max-w-full"
                    >
                      <Select defaultValue="">
                        <option value="">Choose a service</option>
                        {services.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}: {money(x.price_minor, c)}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                    <FormField name="quantity" label="Quantity" required className="w-28">
                      <Input type="number" inputMode="numeric" min={1} defaultValue="1" />
                    </FormField>
                    <SubmitButton variant="secondary">Add service</SubmitButton>
                  </ActionForm>
                )}
                {lines.length > 0 ? (
                  <div>
                    <ConfirmAction
                      action={issueBill}
                      fields={{ id }}
                      triggerLabel="Issue bill"
                      triggerVariant="accent"
                      triggerSize="md"
                      title="Issue this bill?"
                      description={`It gets the next bill number and its services can no longer change. Total ${money(total, c)}.`}
                      confirmLabel="Issue bill"
                      variant="primary"
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
          </Panel>

          {draft ? null : (
            <Panel title="Payments" id="payments">
              {payments.length === 0 ? (
                <p className="text-muted">No payments yet.</p>
              ) : (
                <TableScroll label="Payments">
                  <Table>
                    <thead>
                      <tr>
                        <Th>Received</Th>
                        <Th>Paid by</Th>
                        <Th className="text-right">Amount</Th>
                        <Th>Receipt</Th>
                        {cashier ? (
                          <Th>
                            <span className="sr-only">Actions</span>
                          </Th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((p) => {
                        const paper = receiptOf(p);
                        return (
                          <tr key={p.id}>
                            <Td className="whitespace-nowrap">
                              {formatDateTime(p.received_at, tz)}
                            </Td>
                            <Td>
                              {METHODS[p.method as keyof typeof METHODS] ?? p.method}
                              {p.reference ? (
                                <p className="text-sm text-muted">{p.reference}</p>
                              ) : null}
                            </Td>
                            <Td className="text-right whitespace-nowrap">
                              {money(p.amount_minor, c)}
                            </Td>
                            <Td>
                              {paper && cashier ? (
                                <a className={link} href={`/billing/receipts/${paper.id}/pdf`}>
                                  {receiptNo(paper.number)}
                                </a>
                              ) : paper ? (
                                receiptNo(paper.number)
                              ) : null}
                              {p.status === "void" ? (
                                <Badge variant="danger" className="ml-2">
                                  Void
                                </Badge>
                              ) : null}
                            </Td>
                            {cashier ? (
                              <Td className="text-right">
                                {p.status === "posted" &&
                                p.receipts &&
                                !refunds.some((f) => f.payment_id === p.id) ? (
                                  <ConfirmAction
                                    action={askPaymentCancel}
                                    fields={{ id: p.id }}
                                    triggerLabel="Typed by mistake"
                                    title="Cancel this payment?"
                                    description="For a payment that was typed in by mistake. The Admin decides. After the approval the receipt is marked void and the balance goes back up."
                                    confirmLabel="Ask the Admin"
                                    reasonLabel="What happened"
                                    variant="primary"
                                  />
                                ) : null}
                              </Td>
                            ) : null}
                          </tr>
                        );
                      })}
                    </tbody>
                  </Table>
                </TableScroll>
              )}
              {cashier && bill.status !== "void" && !payments.some((p) => p.status === "posted") ? (
                <div>
                  <ConfirmAction
                    action={voidBill}
                    fields={{ id }}
                    triggerLabel="Void bill"
                    title="Void this bill?"
                    description="It stays on record marked void and is no longer owed."
                    confirmLabel="Void bill"
                    reasonLabel="Reason"
                  />
                </div>
              ) : null}
            </Panel>
          )}
        </div>

        {side ? (
          <div className="flex min-w-0 flex-col gap-6">
            {payable && cashier ? (
              <Panel title={`Take ${money(due, c)}`} id="take">
                <PaymentForm
                  key={`${payments.length} ${due}`}
                  invoiceId={id}
                  paymentId={crypto.randomUUID()}
                  currency={c}
                  due={due}
                />
              </Panel>
            ) : null}
            {payable && cashier && deposits.waiting ? (
              <Alert tone="warning">
                A deposit of this patient still waits for a check.{" "}
                <Link className="inline-flex min-h-11 items-center underline" href="/deposits">
                  Check it first
                </Link>
              </Alert>
            ) : null}
            {payable && cashier && deposits.ready.length ? (
              <Panel title="Paid in before" id="deposit">
                <ul className="flex flex-col divide-y divide-border">
                  {deposits.ready.map((d) => (
                    <li key={d.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
                      <div>
                        <p className="font-semibold">Deposit of {money(d.left, c)}</p>
                        {d.reference ? <p className="text-sm text-muted">{d.reference}</p> : null}
                      </div>
                      <ActionForm
                        key={`${d.left} ${due}`}
                        action={putDepositOnBill}
                        aria-label="Use the deposit"
                      >
                        <input type="hidden" name="payment_id" value={crypto.randomUUID()} />
                        <input type="hidden" name="deposit_id" value={d.id} />
                        <input type="hidden" name="invoice_id" value={id} />
                        <div>
                          <SubmitButton>
                            Take {money(Math.min(d.left, due), c)} off this bill
                          </SubmitButton>
                        </div>
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              </Panel>
            ) : null}
            {payable && memberHas(member, ADMIN) ? (
              <Panel title="Give a discount" id="discount" caption="The bill shows it.">
                <ActionForm action={giveDiscount} aria-label="Give a discount">
                  <input type="hidden" name="invoice_id" value={id} />
                  <input type="hidden" name="currency" value={c} />
                  <FormField
                    name="amount"
                    label={`Discount (${c})`}
                    hint={`At most ${money(due, c)}`}
                    required
                  >
                    <Input inputMode="decimal" autoComplete="off" />
                  </FormField>
                  <FormField name="reason" label="Reason" required>
                    <Input autoComplete="off" />
                  </FormField>
                  <div>
                    <SubmitButton variant="secondary">Give the discount</SubmitButton>
                  </div>
                </ActionForm>
              </Panel>
            ) : null}
            {refunds.length ? (
              <Panel
                title="Waiting for the Admin"
                id="asked"
                link={{ href: "/refunds", label: "All refunds" }}
              >
                <ul className="flex flex-col divide-y divide-border">
                  {refunds.map((f) => (
                    <li key={f.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                      <p className="font-semibold">
                        {f.kind === "payment"
                          ? `Cancel a payment of ${money(f.amount_minor, c)}`
                          : `${lineName.get(f.invoice_line_id ?? "") ?? ""}, ${money(f.amount_minor, c)}`}
                      </p>
                      <p className="text-sm text-muted">{f.reason}</p>
                      {cashier ? (
                        <div>
                          <ConfirmAction
                            action={withdrawRefund}
                            fields={{ id: f.id }}
                            triggerLabel="Take the question back"
                            title="Take this question back?"
                            description="Nothing changes on the bill."
                            confirmLabel="Take it back"
                            variant="primary"
                          />
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </Panel>
            ) : null}
            {cashier && canComeOff.length ? (
              <Panel
                title="Something was not given"
                id="refund"
                caption="A service that was not done, or was on the bill twice."
              >
                <RefundForm
                  key={canComeOff.map((l) => `${l.id}${l.left}`).join()}
                  lines={canComeOff}
                  currency={c}
                  due={due}
                />
              </Panel>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}
