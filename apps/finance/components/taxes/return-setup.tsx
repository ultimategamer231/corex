import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { saveTaxReturn } from "@/app/(app)/settings/tax-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import type { Show } from "@/lib/show";
import type { TaxSetup } from "@/lib/taxes";
import { words } from "@/words";

const W = words.taxes.setup;

/** How often a return is made, and what happens with money left over. */
export function ReturnSetup({
  setup,
  first,
  main,
  currencies,
  show,
}: {
  setup: TaxSetup | null;
  /** The first month a return can be for, when nothing was chosen yet. */
  first: string;
  main: string;
  currencies: string[];
  show: Show;
}) {
  return (
    <ActionForm
      action={saveTaxReturn}
      resetOnSuccess={false}
      aria-label={W.return}
      className={`${CARD} max-w-3xl p-4 sm:p-6`}
    >
      <div>
        <h2 className="font-display text-[19px] font-bold">{W.return}</h2>
        <p className="mt-1 text-muted">{W.returnAbout}</p>
      </div>
      <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <FormField name="period" label={W.period} required>
          <Select defaultValue={setup?.period_months ?? 1}>
            {Object.entries(W.periods).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField name="first_month" label={W.firstMonth} required>
          <Select defaultValue={setup?.first_month ?? 1}>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={i + 1}>
                {show.monthName(`2026-${String(i + 1).padStart(2, "0")}-01`)}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField name="first_day" label={W.firstDay} hint={W.firstDayHint} required>
          <Input type="date" defaultValue={setup?.first_day ?? first} />
        </FormField>
        <FormField name="due_days" label={W.dueDays} hint={W.dueDaysHint}>
          <Input inputMode="numeric" maxLength={3} defaultValue={setup?.due_days ?? ""} />
        </FormField>
        <FormField name="currency" label={W.currency} required>
          <Select defaultValue={setup?.currency ?? main}>
            {currencies.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </Select>
        </FormField>
        <FormField name="left_over" label={W.leftOver} required>
          <Select defaultValue={setup?.left_over ?? "carry"}>
            {Object.entries(words.taxes.leftOvers).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
      </div>
      <div>
        <SubmitButton>{W.save}</SubmitButton>
      </div>
    </ActionForm>
  );
}
