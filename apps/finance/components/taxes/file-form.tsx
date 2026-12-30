import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { fileReturn } from "@/app/(app)/taxes/actions";
import { FormField } from "@/components/action-form";
import { DialogForm } from "@/components/settings/dialog-form";
import { RateField } from "@/components/money/rate-field";
import { rateQuestion } from "@/lib/rates";
import { type Figure, type TaxSetup, taxSum } from "@/lib/taxes";
import { words } from "@/words";

const W = words.taxes;

/** Writes down that a return was handed in, or a correction of one (FIN-26). */
export function FileReturn({
  period,
  to,
  figures,
  setup,
  main,
  today,
  corrects,
}: {
  period: string;
  to: string;
  /** In the main currency, as they are on the screen. */
  figures: readonly Figure[];
  setup: TaxSetup;
  main: string;
  today: string;
  corrects?: string;
}) {
  const other = setup.currency !== main;
  const rate = rateQuestion(main, setup.currency);
  return (
    <DialogForm
      action={fileReturn}
      button={corrects ? W.correctNow : W.file}
      look={corrects ? "secondary" : "accent"}
      title={corrects ? W.correctAsk(period) : W.fileTitle(period)}
      about={corrects ? W.correctAbout : W.fileAbout}
      saving={W.filing}
    >
      <input type="hidden" name="id" value={crypto.randomUUID()} />
      {corrects ? <input type="hidden" name="corrects" value={corrects} /> : null}
      <input type="hidden" name="to" value={to} />
      <input type="hidden" name="collected" value={taxSum(figures, "sold")} />
      <input type="hidden" name="paid" value={taxSum(figures, "bought")} />
      {other ? (
        <>
          <input type="hidden" name="other" value="yes" />
          <input type="hidden" name="fx_divides" value={String(rate.divides)} />
          <RateField
            name="fx_rate"
            label={rate.label}
            hint={W.rateHint}
            currency={setup.currency}
            divides={rate.divides}
            required
          />
          <FormField name="rate_source" label={W.rateSource} hint={W.rateSourceHint} required>
            <Input maxLength={300} autoComplete="off" />
          </FormField>
        </>
      ) : null}
      <FormField name="filed_on" label={W.filedOn} required>
        <Input type="date" defaultValue={today} max={today} />
      </FormField>
      <FormField name="reference" label={W.reference}>
        <Input maxLength={120} autoComplete="off" />
      </FormField>
      <FormField name="left_over" label={W.setup.leftOver}>
        <Select defaultValue={setup.left_over}>
          {Object.entries(W.leftOvers).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </FormField>
    </DialogForm>
  );
}
