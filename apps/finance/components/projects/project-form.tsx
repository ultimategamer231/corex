import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { saveProject } from "@/app/(app)/projects/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { AmountField } from "@/components/money/plain-amount";
import { type Choice, options } from "@/components/money/options";
import { words } from "@/words";

const W = words.projects;

export type ProjectValues = Record<
  | "name"
  | "code"
  | "contact"
  | "branch"
  | "starts"
  | "ends"
  | "income"
  | "cost"
  | "price"
  | "priceCurrency"
  | "note",
  string
>;

export function ProjectForm({
  id,
  start,
  customers,
  branches,
  currencies,
  main,
  hours,
  editing = false,
}: {
  id: string;
  start: ProjectValues;
  customers: Choice[];
  branches: Choice[];
  currencies: string[];
  main: string;
  /** Whether this business writes down hours. */
  hours: boolean;
  editing?: boolean;
}) {
  return (
    <ActionForm action={saveProject} aria-label={editing ? W.edit : W.add} className="max-w-4xl">
      <input type="hidden" name="id" value={id} />
      <div className={`${CARD} grid gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6`}>
        <FormField name="name" label={W.name} required className="sm:col-span-2">
          <Input maxLength={120} autoComplete="off" defaultValue={start.name} />
        </FormField>
        <FormField name="contact" label={W.customer}>
          <Select defaultValue={start.contact}>
            <option value="">{W.noCustomer}</option>
            {options(customers)}
          </Select>
        </FormField>
        <FormField name="code" label={W.code} hint={W.codeHint}>
          <Input maxLength={40} autoComplete="off" defaultValue={start.code} />
        </FormField>
        {branches.length > 0 ? (
          <FormField name="branch" label={W.branch} className="sm:col-span-2">
            <Select defaultValue={start.branch}>
              <option value="">{words.labels.noBranch}</option>
              {options(branches)}
            </Select>
          </FormField>
        ) : null}
        <FormField name="starts_on" label={W.starts}>
          <Input type="date" defaultValue={start.starts} />
        </FormField>
        <FormField name="ends_on" label={W.ends}>
          <Input type="date" defaultValue={start.ends} />
        </FormField>
        <AmountField
          name="income"
          label={W.expectedIncome(main)}
          value={start.income}
          required={false}
        />
        <AmountField name="cost" label={W.expectedCost(main)} value={start.cost} required={false} />
        {hours ? (
          <>
            <AmountField
              name="hour_price"
              label={W.hourPrice}
              hint={W.hourPriceHint}
              value={start.price}
              required={false}
            />
            <FormField name="hour_currency" label={W.hourCurrency}>
              <Select defaultValue={start.priceCurrency}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </FormField>
          </>
        ) : (
          <>
            <input type="hidden" name="hour_price" value={start.price} />
            <input type="hidden" name="hour_currency" value={start.priceCurrency} />
          </>
        )}
        <FormField name="note" label={W.note} className="sm:col-span-2">
          <Textarea rows={3} maxLength={1000} defaultValue={start.note} />
        </FormField>
        <div className="sm:col-span-2">
          <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
            {W.save}
          </SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
