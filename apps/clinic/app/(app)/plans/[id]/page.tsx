import { formatDateTime } from "@corex/core/dates";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { date, money, personName, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { PageHeader } from "@corex/ui/components/page-header";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { Check, MessageCircle, Printer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PlanPayment } from "@/components/plan-payment";
import { SlotFields } from "@/components/slot-fields";
import { dateOf, loadClinicians, shiftDay, timeOf } from "@/lib/clinic";
import { getFeatures } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import {
  doneCount,
  offerLink,
  type Plan,
  PLAN_COLUMNS,
  PLAN_STATUS,
  type PlanSession,
  plainName,
  planTotal,
  sessionState,
  sorted,
} from "@/lib/plans";
import { BILLING, CLINICAL, FRONT_DESK, PATIENT_LIST } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import {
  answerPlan,
  bookSession,
  sendSession,
  setPlanProductGiven,
  setSessionDone,
  stopPlan,
} from "../actions";

export const metadata: Metadata = { title: "Treatment plan" };

type Patient = {
  id: string;
  patient_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  phone: string | null;
};

const PAID = {
  paid: { label: "Paid", variant: "brand" },
  billed: { label: "On a bill", variant: "info" },
  to_pay: { label: "To pay", variant: "warning" },
  refunded: { label: "Refunded", variant: "neutral" },
} as const;

/** A payment on a date is late after it and comes later before it. */
function paymentState(x: { state: string; due_on: string | null }, today: string) {
  if (x.state === "to_pay" && x.due_on && x.due_on !== today)
    return x.due_on < today
      ? ({ label: "Late", variant: "danger" } as const)
      : ({ label: "Later", variant: "neutral" } as const);
  return PAID[x.state as keyof typeof PAID] ?? PAID.to_pay;
}

const PAY_HOW: Record<string, string> = {
  once: "All at once",
  sessions: "Each session",
  parts: "In parts",
};

const ANSWERS = [
  ["accepted", "The patient says yes"],
  ["thinking", "Wants time to think"],
  ["declined", "Said no"],
] as const;

/**
 * One plan: what it costs, the patient's answer, how it is paid and its sessions. The front
 * desk reads names and prices here, never why.
 */
export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, member } = await requireRoles(PATIENT_LIST);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const settings = await getSettings();
  const tz = settings.timezone;
  const found = await supabase
    .from("treatment_plans")
    .select(
      `${PLAN_COLUMNS}, patients(id, patient_number, first_name, middle_name, last_name, phone)`,
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!found) notFound();
  const plan = sorted(found as unknown as Plan & { patients: Patient });
  const [{ on }, clinicians, charges, tooMuch] = await Promise.all([
    getFeatures(),
    loadClinicians(supabase),
    supabase.rpc("plan_charges", { p_plan_ids: [id] }).then(rows),
    supabase.rpc("plan_overpaid", { p_plan_id: id }).then(rows),
  ]);

  const p = plan.patients;
  const c = plan.currency;
  const items = plan.plan_items;
  const sessions = plan.plan_sessions;
  const total = planTotal(items);
  const today = todayIso(tz);
  const doctor = clinicians.find((d) => d.id === plan.doctor_id)?.name ?? "Former doctor";
  const state = PLAN_STATUS[plan.status];
  const desk = memberHas(member, FRONT_DESK);
  const works = on.has("treatment_plans");
  const canPay = desk || memberHas(member, BILLING);
  const accepted = plan.status === "accepted";
  const running = accepted && Boolean(plan.sent_at);
  const billed = charges.some((x) => x.state !== "to_pay");
  const paid = charges
    .filter((x) => x.state === "paid")
    .reduce((sum, x) => sum + Number(x.amount_minor), 0);
  const due = charges.filter((x) => x.state === "to_pay" && (!x.due_on || x.due_on <= today));
  const services = items.filter((i) => i.kind === "service");
  const products = items.filter((i) => i.kind === "product");
  const productTotal = planTotal(products);
  const prices = new Set(services.map((i) => Number(i.unit_price_minor)));
  const eachSession = services.length
    ? `${prices.size === 1 ? `${money([...prices][0], c)} a session` : "Each at its own price"}${productTotal ? `, products ${money(productTotal, c)} today` : ""}`
    : null;
  const whatsapp = offerLink(p.phone, { patient: p.first_name, org: settings.orgName, plan });
  const chargeOf = new Map(charges.map((x) => [x.id, x]));

  const steps = [
    {
      done: true,
      title: `Made by ${doctor}`,
      detail: formatDateTime(plan.created_at, tz),
    },
    {
      done: accepted || plan.status === "finished" || Boolean(plan.sent_at),
      title:
        plan.sent_at || accepted
          ? "Accepted by the patient"
          : plan.status === "declined"
            ? "The patient said no"
            : plan.status === "thinking"
              ? "The patient wants time to think"
              : "The patient answers",
      detail: plan.answered_at ? formatDateTime(plan.answered_at, tz) : "",
    },
    {
      done: paid > 0 && due.length === 0,
      title: plan.sent_at
        ? due.length
          ? `${money(
              due.reduce((sum, x) => sum + Number(x.amount_minor), 0),
              c,
            )} to pay now`
          : `${money(paid, c)} paid`
        : "The way to pay",
      detail: plan.pay_how ? (PAY_HOW[plan.pay_how] ?? "") : "",
    },
    {
      done: plan.status === "finished",
      title: sessions.length
        ? `${doneCount(sessions)} of ${sessions.length} sessions done`
        : "Given to the patient",
      detail: plan.finished_at ? `Finished ${date(plan.finished_at, tz)}` : "",
    },
  ];

  return (
    <>
      <PageHeader
        title={`Treatment plan for ${personName(p)}`}
        description={`${p.patient_number} · ${doctor} · ${date(plan.created_at, tz)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={state?.variant}>{state?.label}</Badge>
            <a
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              href={`/plans/${id}/print`}
              target="_blank"
              rel="noreferrer"
            >
              <Printer aria-hidden="true" />
              Print the offer
              <span className="sr-only"> (opens a new tab)</span>
            </a>
            {whatsapp && desk ? (
              <a
                className={buttonVariants({ variant: "secondary", size: "sm" })}
                href={whatsapp}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle aria-hidden="true" />
                Send on WhatsApp
                <span className="sr-only"> (opens a new tab)</span>
              </a>
            ) : null}
            <Link
              className={buttonVariants({ variant: "secondary", size: "sm" })}
              href={`/patients/${p.id}`}
            >
              Patient
            </Link>
          </div>
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel title="What is in the plan" id="items">
            <TableScroll label="What is in the plan">
              <Table>
                <thead>
                  <tr>
                    <Th>Treatment</Th>
                    <Th className="hidden text-right sm:table-cell">Times</Th>
                    <Th className="hidden text-right sm:table-cell">Price each</Th>
                    <Th className="text-right">Total</Th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={i.id}>
                      <Td>
                        <p className="font-semibold">{plainName(i.description)}</p>
                        {i.note || i.kind === "product" ? (
                          <p className="text-sm text-muted">{i.note ?? "Product"}</p>
                        ) : null}
                        <p className="text-sm text-muted sm:hidden">
                          {i.quantity} times {money(i.unit_price_minor, c)}
                        </p>
                      </Td>
                      <Td className="hidden text-right sm:table-cell">{i.quantity}</Td>
                      <Td className="hidden text-right whitespace-nowrap sm:table-cell">
                        {money(i.unit_price_minor, c)}
                      </Td>
                      <Td className="text-right whitespace-nowrap">
                        {money(i.quantity * Number(i.unit_price_minor), c)}
                      </Td>
                    </tr>
                  ))}
                  <tr className="bg-tint font-bold">
                    <Td>Total</Td>
                    <Td className="hidden sm:table-cell" />
                    <Td className="hidden sm:table-cell" />
                    <Td className="text-right whitespace-nowrap">{money(total, c)}</Td>
                  </tr>
                </tbody>
              </Table>
            </TableScroll>
            <p className="mt-3 text-sm text-muted">
              The prices of the day of the offer. Only the Admin gives a discount, on the bill.
            </p>
          </Panel>

          {plan.sent_at ? (
            <Panel title="Payments" id="payments">
              <p className="mb-3 text-ink-soft">
                {PAY_HOW[plan.pay_how ?? ""]}
                {plan.pay_how === "sessions"
                  ? ". A session goes to the cashier when the patient arrives for it."
                  : ""}
              </p>
              {Number(tooMuch) > 0 ? (
                <div
                  role="note"
                  className="mb-3 rounded-lg bg-warning-subtle px-4 py-3 text-[15px] font-semibold text-warning"
                >
                  {money(tooMuch, c)} on the bill was not received by the patient. The cashier asks
                  the Admin to take it off.
                </div>
              ) : null}
              {charges.length === 0 ? (
                <p className="text-muted">Nothing to pay yet.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border">
                  {charges.map((x) => {
                    const s = paymentState(x, today);
                    return (
                      <li
                        key={x.id}
                        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3"
                      >
                        <div className="min-w-0 flex-1 basis-48">
                          <p className="font-semibold">
                            {x.invoice_id ? (
                              <Link
                                className="inline-flex min-h-11 items-center text-primary underline"
                                href={`/billing/${x.invoice_id}`}
                              >
                                {x.description}
                              </Link>
                            ) : (
                              x.description
                            )}
                          </p>
                          {x.due_on ? (
                            <p className="text-sm text-muted">
                              {x.due_on === today ? "Today" : date(x.due_on, "UTC")}
                            </p>
                          ) : null}
                        </div>
                        <span className="font-semibold tabular-nums">
                          {money(x.amount_minor, c)}
                        </span>
                        <Badge variant={s.variant}>{s.label}</Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
              {running && works && canPay && !billed ? (
                <details className="mt-3 border-t border-border pt-2">
                  <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
                    Choose another way to pay
                  </summary>
                  <div className="py-3">
                    <PlanPayment
                      planId={id}
                      currency={c}
                      total={total}
                      today={today}
                      sessions={eachSession}
                    />
                  </div>
                </details>
              ) : null}
            </Panel>
          ) : accepted && works && canPay ? (
            <Panel title="How will the patient pay?" id="payments">
              <PlanPayment
                planId={id}
                currency={c}
                total={total}
                today={today}
                sessions={eachSession}
              />
            </Panel>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {!plan.sent_at && plan.status !== "stopped" ? (
            <Panel title="The patient's answer" id="answer">
              {desk && works ? (
                <div className="flex flex-wrap gap-2">
                  {ANSWERS.filter(([answer]) => answer !== plan.status).map(([answer, label]) => (
                    <ActionForm key={answer} action={answerPlan}>
                      <input type="hidden" name="id" value={id} />
                      <input type="hidden" name="answer" value={answer} />
                      <SubmitButton
                        size="sm"
                        variant={answer === "accepted" ? "accent" : "secondary"}
                      >
                        {label}
                      </SubmitButton>
                    </ActionForm>
                  ))}
                </div>
              ) : (
                <p className="font-semibold">{state?.label}</p>
              )}
              <p className="mt-3 text-sm text-muted">
                Nothing is billed until the patient accepts.
              </p>
            </Panel>
          ) : null}

          <Panel title="Where it stands" id="steps">
            <ol className="flex flex-col gap-3">
              {steps.map((s, i) => (
                <li key={s.title} className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                      s.done ? "bg-primary text-white" : "bg-surface-muted text-ink-soft",
                    )}
                  >
                    {s.done ? <Check className="size-4" /> : i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {s.title}
                      <span className="sr-only">{s.done ? " (done)" : " (not done yet)"}</span>
                    </p>
                    {s.detail ? <p className="text-sm text-muted">{s.detail}</p> : null}
                  </div>
                </li>
              ))}
            </ol>
            {plan.stopped_at ? (
              <p className="mt-4 border-t border-border pt-3">
                <span className="font-semibold">Stopped {date(plan.stopped_at, tz)}:</span>{" "}
                {plan.stop_reason}
              </p>
            ) : null}
            {desk && (plan.status === "offered" || plan.status === "thinking" || accepted) ? (
              <div className="mt-4 border-t border-border pt-4">
                <ConfirmAction
                  action={stopPlan}
                  fields={{ id }}
                  triggerLabel="Stop the plan"
                  title="Stop this plan?"
                  description="Booked sessions are cancelled. The patient owes only what was received."
                  confirmLabel="Stop the plan"
                  reasonLabel="Reason"
                />
              </div>
            ) : null}
          </Panel>

          {accepted || doneCount(sessions) || products.some((i) => i.given_at) ? (
            <Panel title="Sessions" id="sessions">
              <div className="flex flex-col gap-5">
                {services.map((item) => {
                  const mine = sessions.filter((s) => s.item_id === item.id);
                  const first = mine.find((s) => sessionState(s) === "open");
                  const shown = mine.filter((s) => sessionState(s) !== "open" || s === first);
                  const toPay = mine.find(
                    (s) => !s.done_at && !(s.charge_id && chargeOf.has(s.charge_id)),
                  );
                  const rest = mine.length - shown.length;
                  // The next one is suggested some days after the last, at the same time.
                  const last = mine
                    .map((s) => s.appointments)
                    .filter((a) => a && a.status !== "cancelled")
                    .at(-1);
                  const after = last ? shiftDay(dateOf(last.starts_at, tz), 3) : "";
                  return (
                    <div key={item.id}>
                      {services.length > 1 ? (
                        <h3 className="mb-1 font-bold">{plainName(item.description)}</h3>
                      ) : null}
                      <ul className="flex flex-col divide-y divide-border">
                        {shown.map((s) => (
                          <SessionRow
                            key={s.id}
                            session={s}
                            timezone={tz}
                            charge={s.charge_id ? chargeOf.get(s.charge_id)?.state : undefined}
                            bySession={plan.pay_how === "sessions"}
                            can={{
                              mark: running && memberHas(member, CLINICAL),
                              undo:
                                (running || plan.status === "finished") &&
                                memberHas(member, CLINICAL),
                              book: accepted && works && desk,
                              send: running && canPay && s === toPay,
                            }}
                            clinicians={clinicians}
                            slot={{
                              clinician_id: last?.clinician_id ?? plan.doctor_id,
                              date: after > today ? after : shiftDay(today, 1),
                              time: last ? timeOf(last.starts_at, tz) : undefined,
                              duration_minutes: 30,
                            }}
                            today={today}
                          />
                        ))}
                      </ul>
                      {rest > 0 ? (
                        <p className="border-t border-border pt-3 text-sm text-muted">
                          {rest === 1 ? "1 more session" : `${rest} more sessions`}, not booked yet.
                        </p>
                      ) : null}
                    </div>
                  );
                })}
                {products.length ? (
                  <ul className="flex flex-col divide-y divide-border">
                    {products.map((i) => (
                      <li key={i.id} className="flex flex-wrap items-center gap-3 py-3">
                        <div className="min-w-0 flex-1 basis-40">
                          <p className="font-semibold">
                            {i.quantity > 1 ? `${i.quantity} times ` : ""}
                            {plainName(i.description)}
                          </p>
                          <p className="text-sm text-muted">
                            {i.given_at ? `Given ${date(i.given_at, tz)}` : "Not given yet"}
                          </p>
                        </div>
                        {canPay && (running || plan.status === "finished") ? (
                          <ActionForm action={setPlanProductGiven}>
                            <input type="hidden" name="id" value={i.id} />
                            <input
                              type="hidden"
                              name="done"
                              value={i.given_at ? "false" : "true"}
                            />
                            <SubmitButton size="sm" variant="secondary">
                              {i.given_at ? "Not given after all" : "Mark as given"}
                              <span className="sr-only">: {plainName(i.description)}</span>
                            </SubmitButton>
                          </ActionForm>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}

const SESSION = {
  done: { label: "Done", variant: "brand" },
  here: { label: "Is here", variant: "info" },
  booked: { label: "Booked", variant: "info" },
  open: { label: "Not booked", variant: "neutral" },
} as const;

function SessionRow({
  session: s,
  timezone,
  charge,
  bySession,
  can,
  clinicians,
  slot,
  today,
}: {
  session: PlanSession;
  timezone: string;
  /** The state of its own payment, when sessions are paid one by one. */
  charge: string | undefined;
  bySession: boolean;
  can: { mark: boolean; undo: boolean; book: boolean; send: boolean };
  clinicians: { id: string; name: string }[];
  slot: { clinician_id?: string; date: string; time?: string; duration_minutes?: number };
  today: string;
}) {
  const state = sessionState(s);
  const badge = SESSION[state];
  const pay = charge ? PAID[charge as keyof typeof PAID] : undefined;
  const missed = state === "open" && s.appointments?.status === "no_show";
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">Session {s.number}</p>
          <p className="text-sm text-muted">
            {s.done_at
              ? formatDateTime(s.done_at, timezone)
              : state !== "open" && s.appointments
                ? formatDateTime(s.appointments.starts_at, timezone)
                : missed
                  ? "The patient did not come. Book it again."
                  : "No time yet"}
          </p>
        </div>
        <span className="flex flex-wrap gap-1.5">
          {pay ? <Badge variant={pay.variant}>{pay.label}</Badge> : null}
          <Badge variant={badge.variant}>{badge.label}</Badge>
        </span>
      </div>
      <div className="flex flex-wrap gap-2 empty:hidden">
        {s.done_at ? (
          can.undo ? (
            <ActionForm action={setSessionDone}>
              <input type="hidden" name="id" value={s.id} />
              <input type="hidden" name="done" value="false" />
              <SubmitButton size="sm" variant="secondary">
                Not done after all<span className="sr-only">: session {s.number}</span>
              </SubmitButton>
            </ActionForm>
          ) : null
        ) : (
          <>
            {can.mark ? (
              <ActionForm action={setSessionDone}>
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="done" value="true" />
                <SubmitButton size="sm" variant={state === "here" ? "primary" : "secondary"}>
                  Mark as done<span className="sr-only">: session {s.number}</span>
                </SubmitButton>
              </ActionForm>
            ) : null}
            {bySession && can.send && !charge ? (
              <ActionForm action={sendSession}>
                <input type="hidden" name="id" value={s.id} />
                <SubmitButton size="sm" variant="secondary">
                  Pay now at the cashier<span className="sr-only">: session {s.number}</span>
                </SubmitButton>
              </ActionForm>
            ) : null}
          </>
        )}
      </div>
      {state === "open" && can.book ? (
        <details>
          <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
            Book session {s.number}
          </summary>
          <ActionForm
            key={`${s.id} ${slot.date}`}
            action={bookSession}
            resetOnSuccess={false}
            aria-label={`Book session ${s.number}`}
            className="py-2"
          >
            <input type="hidden" name="id" value={s.id} />
            <SlotFields clinicians={clinicians} defaults={slot} today={today} />
            <div>
              <SubmitButton pendingLabel="Booking...">Book</SubmitButton>
            </div>
          </ActionForm>
        </details>
      ) : null}
    </li>
  );
}
