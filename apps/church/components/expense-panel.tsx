import type { Currency } from "@corex/core/money";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { date, money } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { Card } from "@corex/ui/components/card";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import {
  addReceipt,
  approveExpense,
  cancelExpense,
  payExpense,
  refuseExpense,
  withdrawExpense,
} from "@/app/(app)/expenses/actions";
import { FormField } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { ReceiptPhoto } from "@/components/receipt-photo";
import { shortDay } from "@/lib/door";
import { CURRENCY_NAME, methodWord, typed } from "@/lib/giving";
import type { moneyAccess } from "@/lib/giving-access";
import { type Expense, expenseState, PAID_WITH } from "@/lib/spending";

/** One expense, and what this person can do about it (CHU-13). */
export async function ExpensePanel({
  expense: e,
  access,
  today,
  timezone,
  demo,
  back,
  photoFailed,
  decidedOn,
}: {
  expense: Expense;
  access: Awaited<ReturnType<typeof moneyAccess>>;
  today: string;
  timezone: string;
  demo: boolean;
  back: string;
  photoFailed: boolean;
  decidedOn: string | null;
}) {
  const { approver, treasurer, supabase } = access;
  const receipts = rows(await supabase.rpc("receipt_list", { p_expense: e.id }));
  const state = expenseState(e, { approver, treasurer });
  const asked = money(e.amount_minor, e.currency);
  const fields = { expense: e.id };
  const mayDecide = approver && !e.mine;
  const facts: [string, string | null][] = [
    ["Paid from", e.type],
    ["Department", e.department],
    ["Needed on", e.needed_on ? shortDay(e.needed_on) : null],
    ["For", e.detail],
    [
      e.status === "refused" ? "Refused by" : "Approved by",
      e.decided_by && e.status !== "withdrawn" ? `${e.decided_by}, ${decidedOn}` : null,
    ],
    [
      "Paid",
      e.paid_on && e.method
        ? `${shortDay(e.paid_on)}, ${methodWord(e.method)}${e.reference ? `, number ${e.reference}` : ""}`
        : null,
    ],
    ["Paid by", e.paid_by],
    [
      "Cancelled",
      e.cancelled_on && e.cancelled_by ? `${shortDay(e.cancelled_on)}, ${e.cancelled_by}` : null,
    ],
    ["Reason", e.reason],
  ];
  const mayAdd = (e.mine || treasurer) && ["waiting", "approved", "paid"].includes(e.status);
  return (
    <>
      {/* On a phone the title above the list is not there. */}
      <h1 className="sr-only lg:hidden">Expense</h1>
      <Link
        href={back}
        className="mb-3 inline-flex min-h-11 items-center gap-1 font-semibold text-primary lg:hidden"
      >
        <ChevronLeft aria-hidden="true" className="size-5" />
        Expenses
      </Link>
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="text-xl font-bold break-words">{e.what}</h2>
          <Badge variant={state.tone}>{state.label}</Badge>
        </div>
        <p className="mt-1 text-sm text-ink-soft">
          Asked by {e.mine ? `you, ` : `${e.asked_by}, `}
          {date(e.asked_at, timezone)}
        </p>
        <p className="mt-3 font-display text-3xl font-extrabold tabular-nums">
          {money(e.paid_minor ?? e.amount_minor, e.currency)}
        </p>
        {e.paid_minor !== null && e.paid_minor !== e.amount_minor ? (
          <p className="text-sm text-ink-soft tabular-nums">Approved: {asked}</p>
        ) : null}
        {photoFailed && receipts.length === 0 ? (
          <Alert tone="warning" className="mt-4">
            The expense is saved, but its photo is not. Add the photo again.
          </Alert>
        ) : null}
        <dl className="mt-3 divide-y divide-border-subtle">
          {facts
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-3">
                <dt className="shrink-0 text-ink-soft">{label}</dt>
                <dd className="min-w-0 text-right font-semibold break-words">{value}</dd>
              </div>
            ))}
          <div className="flex items-center justify-between gap-4 py-1">
            <dt className="shrink-0 text-ink-soft">
              {receipts.length > 1 ? "Receipts" : "Receipt"}
            </dt>
            <dd className="flex min-w-0 flex-wrap justify-end gap-x-3">
              {receipts.length === 0 ? (
                <span className="py-2 text-muted">No photo</span>
              ) : (
                receipts.map((r, i) => (
                  <a
                    key={r.id}
                    href={`/expenses/receipts/${e.id}/${r.id}`}
                    target="_blank"
                    rel="noreferrer"
                    title={`Added by ${r.added_by}, ${date(r.added_at, timezone)}`}
                    className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
                  >
                    {receipts.length > 1 ? `Open photo ${i + 1}` : "Open photo"}
                  </a>
                ))
              )}
            </dd>
          </div>
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">
          {e.status === "waiting" && mayDecide ? (
            <ConfirmAction
              action={approveExpense}
              fields={fields}
              triggerLabel="Approve"
              triggerVariant="accent"
              triggerSize="md"
              title={`Approve ${asked}?`}
              description={`For ${e.what}. The treasurer can then pay up to this amount.`}
              confirmLabel="Approve it"
              variant="primary"
            />
          ) : null}
          {e.status === "approved" && treasurer ? (
            <FormDialog
              trigger="Write down the payment"
              variant="accent"
              title={`Pay ${e.what}`}
              description={`${asked} was approved. What it really cost can be less, never more.`}
              action={payExpense}
              submit="It is paid"
            >
              <input type="hidden" name="expense" value={e.id} />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  name="amount"
                  label={`Paid, in ${CURRENCY_NAME[e.currency as Currency]}`}
                  required
                >
                  <Input
                    inputMode="decimal"
                    autoComplete="off"
                    defaultValue={typed(e.amount_minor)}
                  />
                </FormField>
                <FormField name="date" label="Day" required>
                  <Input type="date" defaultValue={today} max={today} />
                </FormField>
                <FormField name="method" label="How" required>
                  <Select defaultValue="cash">
                    {Object.entries(PAID_WITH).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField name="reference" label="Number, if there is one">
                  <Input maxLength={60} autoComplete="off" />
                </FormField>
              </div>
              <ReceiptPhoto demo={demo} />
            </FormDialog>
          ) : null}
          {mayDecide && (e.status === "waiting" || e.status === "approved") ? (
            <ConfirmAction
              action={refuseExpense}
              fields={fields}
              triggerLabel={e.status === "waiting" ? "Refuse" : "Refuse after all"}
              triggerSize="md"
              title={`Refuse ${asked}?`}
              description="It is not paid. Your reason is shown to the person who asked."
              confirmLabel="Refuse it"
              reasonLabel="Why"
            />
          ) : null}
          {e.mine && (e.status === "waiting" || e.status === "approved") ? (
            <ConfirmAction
              action={withdrawExpense}
              fields={fields}
              triggerLabel="Take it back"
              triggerSize="md"
              title="Take this back?"
              description="It is no longer needed. It stays in the list."
              confirmLabel="Take it back"
              variant="primary"
            />
          ) : null}
          {mayAdd && !demo && receipts.length < 6 ? (
            <FormDialog
              trigger="Add a photo"
              title="Add the photo of a receipt"
              description="A photo stays with the expense and cannot be taken away."
              action={addReceipt}
            >
              <input type="hidden" name="expense" value={e.id} />
              <ReceiptPhoto required demo={demo} />
            </FormDialog>
          ) : null}
          {e.status === "paid" && mayDecide && !e.paid_by_me ? (
            <ConfirmAction
              action={cancelExpense}
              fields={fields}
              triggerLabel="Cancel this expense"
              triggerVariant="ghost"
              triggerSize="md"
              title={`Cancel ${money(e.paid_minor ?? 0, e.currency)}?`}
              description="For money that came back, or a payment that never happened. It is taken off today; the day it was paid stays as it was."
              confirmLabel="Cancel the expense"
              reasonLabel="What happened"
            />
          ) : null}
        </div>
        {e.status === "waiting" ? (
          <p className="mt-3 text-sm text-muted">Whoever asks for the money cannot approve it.</p>
        ) : null}
      </Card>
    </>
  );
}
