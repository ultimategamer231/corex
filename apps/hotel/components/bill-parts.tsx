import { money } from "@corex/product/format";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Badge } from "@corex/ui/components/badge";
import { Input } from "@corex/ui/components/input";
import { Coins } from "lucide-react";
import { checkPayment, setRate } from "@/app/(app)/bills/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Facts, Lines } from "@/components/bits";
import { FormDialog } from "@/components/form-dialog";
import type { Bill } from "@/lib/bill";
import { balanceWords, methodName, rateWords } from "@/lib/money";

/** Total, paid and what is left; what the coming nights add is said, not added. */
export function BillFacts({
  bill,
  className,
}: {
  bill: Omit<Bill, "guest_name">;
  className?: string;
}) {
  const c = bill.currency;
  const left = balanceWords(bill.balance_minor ?? 0);
  return (
    <Facts
      className={className}
      rows={[
        ...(bill.discount_minor
          ? ([["Discount", money(bill.discount_minor, c)]] as [string, string][])
          : []),
        ["Total", money((bill.charged_minor ?? 0) + (bill.discount_minor ?? 0), c)],
        ["Paid", money(bill.paid_minor, c)],
        ...(bill.to_check_minor
          ? ([["Still to check", money(bill.to_check_minor, c)]] as [string, string][])
          : []),
        [
          left.label,
          <span
            key="left"
            className={
              left.amount > 0
                ? "font-display text-xl font-bold text-warning"
                : "font-display text-xl font-bold"
            }
          >
            {money(left.amount, c)}
          </span>,
        ],
        ...(bill.coming_minor
          ? ([["Nights to come", money(bill.coming_minor, c)]] as [string, string][])
          : []),
      ]}
    />
  );
}

export type ToCheck = {
  id: string;
  bill_id: string;
  receipt: string;
  method: string;
  currency: string;
  amount_minor: number;
  /** One payment for several invoices of a company: all of it. */
  whole_minor: number | null;
  reference: string | null;
};

/** Mobile money and bank payments that nobody has seen in the account yet (HOT-06). */
export function MoneyToCheck({
  payments,
  guestOf,
}: {
  payments: ToCheck[];
  guestOf: (bill: string) => string;
}) {
  return (
    <Lines>
      {payments.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
          <div className="min-w-0">
            <p className="font-semibold">
              {money(p.whole_minor ?? p.amount_minor, p.currency)} from {guestOf(p.bill_id)}
            </p>
            <p className="text-sm text-ink-soft">
              {methodName(p.method)}, number{" "}
              <strong className="wrap-anywhere">{p.reference}</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <ActionForm action={checkPayment} className="gap-2">
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="found" value="true" />
              <SubmitButton size="sm">
                It is there<span className="sr-only"> {p.reference}</span>
              </SubmitButton>
            </ActionForm>
            <ConfirmAction
              action={checkPayment}
              fields={{ id: p.id }}
              triggerLabel={
                <>
                  Not there<span className="sr-only"> {p.reference}</span>
                </>
              }
              title="The money is not there?"
              description="The payment does not count on the bill. If the money comes later, take the payment again with the same number."
              confirmLabel="It is not there"
            />
          </div>
        </li>
      ))}
    </Lines>
  );
}

/** The rate of the day; the office can change it. */
export function RateButton({ rate }: { rate: number | null }) {
  return (
    <FormDialog
      trigger={
        <>
          <Coins aria-hidden="true" />
          {rate ? rateWords(rate) : "Set the rate of the day"}
        </>
      }
      title="Rate of the day"
      description="Payments from now on use the new rate. Old payments keep theirs."
      action={setRate}
    >
      <FormField name="rate" label="Liberian dollars for US$1" required>
        <Input inputMode="decimal" defaultValue={rate ?? ""} autoComplete="off" />
      </FormField>
    </FormDialog>
  );
}

export function RequestBadge({ state }: { state: string }) {
  return state === "waiting" ? (
    <Badge variant="warning">Waiting</Badge>
  ) : state === "approved" ? (
    <Badge variant="brand">Approved</Badge>
  ) : (
    <Badge variant="danger">Refused</Badge>
  );
}
