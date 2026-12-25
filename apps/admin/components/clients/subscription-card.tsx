import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@corex/ui/components/card";
import { Input } from "@corex/ui/components/input";
import { Pencil, Plus } from "lucide-react";
import Link from "next/link";
import {
  addMaintenance,
  giveMoreDays,
  keepSubscription,
  saveSubscription,
  stopSubscription,
} from "@/app/(app)/clients/actions";
import { FormField } from "@/components/action-form";
import { MaintenanceFields, SubscriptionFields } from "@/components/clients/billing-fields";
import { NextInvoice } from "@/components/clients/next-invoice";
import { ConfirmAction } from "@/components/confirm-action";
import { FormDialog } from "@/components/form-dialog";
import { extrasOf, extrasTotal, type HostingCheck, money } from "@/lib/clients";
import type { ClientSummary } from "@/lib/clients-data";
import { isShut, subscriptionState } from "@/lib/dashboard";
import { addDays, formatDay, todayIso } from "@/lib/format";
import { INVOICE_STATUS_TEXT } from "@/lib/invoices";

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-sm text-muted">{term}</dt>
      <dd className="font-semibold text-ink">{children}</dd>
    </div>
  );
}

/**
 * How a client pays after going live: a Managed plan by the year or the month, or
 * maintenance for a client who bought the system (docs/monthly-billing-plan.md).
 */
export function SubscriptionCard({
  summary,
  check,
  hosting,
  owner,
}: {
  summary: ClientSummary;
  check: HostingCheck;
  /** The hosting cost per month, or what to do when it is missing. */
  hosting: React.ReactNode;
  /** The signed-in admin is the owner, who may give more days. */
  owner: boolean;
}) {
  const { contract, deployment, subscription, overview } = summary;
  const handover = contract?.plan === "handover";
  const ended = Boolean(subscription?.ended_at) || overview?.state === "ended";
  // Maintenance that has ended can be started again; a Managed plan keeps showing its end.
  const shown = subscription && !(handover && ended) ? subscription : null;
  const monthly = shown?.period === "month";
  const extras = extrasOf(shown?.extras);
  const state = overview ? subscriptionState(overview.state) : null;
  const running = shown && !shown.paused_at && !ended;
  const warrantyEnds = deployment?.warranty_ends_on;
  const moreDays = !handover && (shown?.keep_open_until ?? "") >= todayIso();
  const each = monthly ? "a month" : "a year";

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <CardTitle>{handover ? "Handover" : "Subscription"}</CardTitle>
          {shown && state ? <Badge variant={state.variant}>{state.label}</Badge> : null}
        </div>
        {shown && !ended ? (
          <FormDialog
            action={saveSubscription}
            triggerLabel={handover ? "Edit maintenance" : "Edit subscription"}
            triggerIcon={<Pencil aria-hidden="true" />}
            title={handover ? "Edit maintenance" : "Edit subscription"}
            description="New prices are used from the next invoice. Invoices already made do not change."
          >
            <SubscriptionFields
              values={{
                id: shown.id,
                currency: shown.currency,
                period: shown.period,
                amountMinor: shown.renewal_amount_minor,
                monthsPerInvoice: shown.months_per_invoice,
                extras,
                nextOn: shown.next_renewal_on,
              }}
            />
          </FormDialog>
        ) : handover && contract && deployment?.environment !== "ended" ? (
          <FormDialog
            action={addMaintenance}
            triggerLabel="Add maintenance"
            triggerIcon={<Plus aria-hidden="true" />}
            title="Add maintenance"
            description="Only when the client asks for it. It starts the day after the free 60-day warranty."
            submitLabel="Add maintenance"
          >
            <MaintenanceFields
              contractId={contract.id}
              currency={contract.currency}
              live={Boolean(deployment?.went_live_on)}
            />
          </FormDialog>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {handover ? (
          <p className="text-[15px] text-ink-soft">
            Handover plan: the client hosts the system. A free 60-day warranty starts at go-live
            {warrantyEnds ? ` and ends ${formatDay(warrantyEnds)}` : ""}.
            {shown ? "" : " They have no maintenance."}
          </p>
        ) : null}

        {shown && contract ? (
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {handover ? null : (
              <Row term={monthly ? "Setup" : "First-year fee"}>
                {money(contract.total_minor, contract.currency)}
              </Row>
            )}
            <Row term={handover ? "Maintenance" : monthly ? "Monthly price" : "Yearly renewal"}>
              {money(shown.renewal_amount_minor, shown.currency)} {each}
              {extras.length > 0 ? (
                <ul aria-label="Extras" className="text-sm font-normal text-ink-soft">
                  {extras.map((e, i) => (
                    <li key={i}>
                      + {e.quantity} × {e.name}:{" "}
                      {money(e.quantity * e.unit_amount_minor, shown.currency)}
                    </li>
                  ))}
                  <li className="font-semibold text-ink">
                    Total {money(shown.renewal_amount_minor + extrasTotal(extras), shown.currency)}{" "}
                    {each}
                  </li>
                </ul>
              ) : null}
            </Row>
            <Row term="Paid until">
              {overview?.paid_until ? formatDay(overview.paid_until) : "—"}
              {moreDays && shown.keep_open_until ? (
                <span className="block text-sm font-normal text-ink-soft">
                  Open until {formatDay(shown.keep_open_until)}: {shown.keep_open_reason}
                </span>
              ) : null}
            </Row>
            <Row term={monthly ? "Next month to invoice" : "Next renewal"}>
              {shown.next_renewal_on
                ? formatDay(shown.next_renewal_on)
                : handover
                  ? "The day after the warranty"
                  : monthly
                    ? "The day it goes live"
                    : "One year after go-live"}
              {monthly && shown.months_per_invoice > 1 ? (
                <span className="block text-sm font-normal text-ink-soft">
                  Each invoice covers {shown.months_per_invoice} months
                </span>
              ) : null}
            </Row>
            {overview?.invoice_id ? (
              <Row term={overview.invoice_status === "paid" ? "Last invoice" : "Open invoice"}>
                <Link
                  href={`/invoices/${overview.invoice_id}`}
                  className="inline-flex min-h-11 min-w-11 items-center text-primary underline"
                >
                  {overview.invoice_number ?? "Draft invoice"}
                </Link>
                <span className="block text-sm font-normal text-ink-soft">
                  {INVOICE_STATUS_TEXT[overview.invoice_status ?? ""] ?? overview.invoice_status}
                  {overview.invoice_due_on && overview.invoice_status !== "paid"
                    ? ` · due ${formatDay(overview.invoice_due_on)}`
                    : ""}
                </span>
              </Row>
            ) : null}
            {handover ? null : <Row term="Hosting cost">{hosting}</Row>}
          </dl>
        ) : handover ? null : (
          <p className="text-muted">No subscription.</p>
        )}

        {overview && shown?.stops_on && !ended ? (
          <Alert tone="warning">
            {overview.state === "stop_now"
              ? `This client stopped on ${formatDay(shown.stops_on)}. They can look and export for 30 days. Then set the system to Ended with Edit deployment.`
              : `They told you on ${formatDay(shown.notice_on)} that they want to stop. The last day is ${formatDay(addDays(shown.stops_on, -1))}; no invoice goes past it.`}
          </Alert>
        ) : overview && shown && isShut(overview.state) ? (
          <Alert tone="danger">
            {overview.state === "view_only"
              ? `Not paid. Since ${formatDay(addDays(overview.open_until ?? "", 1))} they can only look, print and export, until ${formatDay(overview.view_until)}. Then the system is closed.`
              : overview.state === "closed"
                ? `Not paid, and closed since ${formatDay(addDays(overview.view_until ?? "", 1))}. Their data is kept.`
                : `Not paid. Support and updates stopped after ${formatDay(overview.open_until)}; their system keeps working.`}{" "}
            Record the payment on the invoice, and {monthly ? "the month" : "the year"} starts that
            day.
          </Alert>
        ) : overview?.state === "due_soon" &&
          overview.open_until &&
          overview.invoice_status !== "paid" ? (
          <Alert tone="warning">
            {handover
              ? `Support and updates stop after ${formatDay(overview.open_until)} if the invoice is not paid.`
              : `The last day is ${formatDay(overview.open_until)} if the invoice is not paid. After it they can only look and export.`}
          </Alert>
        ) : null}

        {running ? (
          <div className="flex flex-wrap gap-2">
            {shown.next_renewal_on &&
            (monthly || !overview?.invoice_id) &&
            (!shown.stops_on || shown.next_renewal_on < shown.stops_on) ? (
              <NextInvoice
                subscriptionId={shown.id}
                monthly={monthly}
                months={shown.months_per_invoice}
                from={formatDay(shown.next_renewal_on)}
              />
            ) : null}
            {owner && !handover && shown.next_renewal_on ? (
              moreDays ? (
                <ConfirmAction
                  action={giveMoreDays}
                  fields={{ subscriptionId: shown.id, until: "" }}
                  triggerLabel="Take the extra days back"
                  title="Take the extra days back?"
                  description="The last day is again the one that is paid."
                  confirmLabel="Take back"
                />
              ) : (
                <FormDialog
                  action={giveMoreDays}
                  triggerLabel="Give more days"
                  title="Give more days"
                  description="For money that is on its way, for example a bank transfer. Their system stays open until this day. It is kept in the activity log with your reason."
                  submitLabel="Give more days"
                >
                  <input type="hidden" name="subscriptionId" value={shown.id} />
                  <FormField
                    name="until"
                    label="Open until"
                    required
                    hint="At most 30 days from today"
                  >
                    <Input
                      type="date"
                      min={todayIso()}
                      max={addDays(todayIso(), 30)}
                      defaultValue={addDays(todayIso(), 3)}
                    />
                  </FormField>
                  <FormField name="reason" label="Why" required>
                    <Input maxLength={200} placeholder="Bank transfer not confirmed yet" />
                  </FormField>
                </FormDialog>
              )
            ) : null}
            {shown.stops_on ? (
              <ConfirmAction
                action={keepSubscription}
                fields={{ subscriptionId: shown.id }}
                triggerLabel="They are staying"
                title="Keep this client?"
                description="The stop date is taken away, and invoices go on as before."
                confirmLabel="Keep client"
                variant="primary"
              />
            ) : (
              <FormDialog
                action={stopSubscription}
                triggerLabel={handover ? "Stop maintenance" : "Client wants to stop"}
                title={handover ? "Stop maintenance" : "Client wants to stop"}
                description={
                  monthly
                    ? "They tell you 30 days before, and pay until the end of the month that has started by then. Nothing already paid is given back."
                    : "It goes on until the end of the year they paid for. No renewal invoice is made after that."
                }
                submitLabel="Set the stop date"
              >
                <input type="hidden" name="subscriptionId" value={shown.id} />
                <FormField name="noticeOn" label="The day they told you" required>
                  <Input type="date" defaultValue={todayIso()} />
                </FormField>
              </FormDialog>
            )}
          </div>
        ) : null}

        {handover ? null : check.kind === "low" ? (
          <Alert tone="warning">
            {monthly ? "A year of payments" : "The yearly renewal"} is {check.multiple}× the hosting
            cost, below your {check.minimum}× minimum.
          </Alert>
        ) : check.kind === "ok" ? (
          <Alert tone="success">
            {monthly ? "A year of payments" : "The yearly renewal"} is {check.multiple}× the hosting
            cost, above your {check.minimum}× minimum.
          </Alert>
        ) : check.kind === "cannot_compare" ? (
          <Alert tone="info">
            The {monthly ? "price" : "renewal"} and the hosting cost are in different currencies, so
            they cannot be compared.
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}
