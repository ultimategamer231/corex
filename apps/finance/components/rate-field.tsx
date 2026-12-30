import { Input } from "@corex/ui/components/input";
import { rateQuestion } from "@/lib/rates";
import { FormField } from "./action-form";

/** The exchange rate of a form, asked in the direction people use for these two currencies. */
export function RateField({ main, other, hint }: { main: string; other: string; hint: string }) {
  const { label, divides } = rateQuestion(main, other);
  return (
    <div>
      <input type="hidden" name="fx_divides" value={String(divides)} />
      <FormField name="fx_rate" label={label} hint={hint}>
        <Input inputMode="decimal" autoComplete="off" />
      </FormField>
    </div>
  );
}
