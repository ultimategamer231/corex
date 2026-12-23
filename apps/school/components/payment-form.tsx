import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { recordPayment } from "@/app/(app)/fees/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { METHOD } from "@/lib/payments";

/** Records a payment on one invoice; with `list`, the payments page opens after it. */
export function PaymentForm({
  invoiceId,
  currency,
  today,
  list = false,
}: {
  invoiceId: string;
  currency: string;
  /** Today at the school, as YYYY-MM-DD. */
  today: string;
  list?: boolean;
}) {
  return (
    <ActionForm
      action={recordPayment}
      aria-label="Record a payment"
      className="max-w-2xl rounded-xl border border-border bg-background p-5"
    >
      <input type="hidden" name="payment_id" value={crypto.randomUUID()} />
      <input type="hidden" name="invoice_id" value={invoiceId} />
      <input type="hidden" name="currency" value={currency} />
      {list ? <input type="hidden" name="then" value="list" /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="amount" label={`Amount (${currency})`} required>
          <Input inputMode="decimal" placeholder="1,000.00" />
        </FormField>
        <FormField name="method" label="Paid by" required>
          <Select defaultValue="cash">
            {Object.entries(METHOD).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField name="reference" label="Reference" hint="Mobile money or bank reference.">
          <Input />
        </FormField>
        <FormField name="received_on" label="Date received" required>
          <Input type="date" defaultValue={today} max={today} />
        </FormField>
      </div>
      <div>
        <SubmitButton variant="accent" pendingLabel="Recording...">
          Record payment
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
