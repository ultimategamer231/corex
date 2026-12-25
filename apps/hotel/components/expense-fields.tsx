import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { FormField } from "@/components/action-form";
import { type ExpenseKind, EXPENSES } from "@/lib/cash";
import { CURRENCY_NAMES, METHODS } from "@/lib/money";

/** What the hotel has to pay; for a repair, `repair` keeps the two together. */
export function ExpenseFields({
  kind = "other",
  what,
  repair,
}: {
  kind?: ExpenseKind;
  what?: string;
  repair?: string;
}) {
  return (
    <>
      {repair ? <input type="hidden" name="repair" value={repair} /> : null}
      <FormField name="what" label="What for?" required>
        <Input maxLength={200} autoComplete="off" defaultValue={what} />
      </FormField>
      <div className="grid grid-cols-2 gap-4">
        <FormField name="amount" label="Amount" required>
          <Input inputMode="decimal" autoComplete="off" />
        </FormField>
        <FormField name="currency" label="Currency">
          <Select defaultValue="USD">
            {Object.entries(CURRENCY_NAMES).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField name="kind" label="Kind">
          <Select defaultValue={kind}>
            {Object.entries(EXPENSES).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField name="method" label="Paid from">
          <Select defaultValue="cash">
            {Object.entries(METHODS).map(([key, label]) => (
              <option key={key} value={key}>
                {key === "cash" ? "Cash box" : label}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      <FormField name="detail" label="How much and why" hint="For example 40 gallons at US$4.50">
        <Input maxLength={500} autoComplete="off" />
      </FormField>
    </>
  );
}
