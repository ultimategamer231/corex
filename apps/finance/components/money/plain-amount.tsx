import { Input } from "@corex/ui/components/input";
import { FormField } from "@/components/action-form";

/** An amount in a form whose currency stands in its label. */
export function AmountField({
  name,
  label,
  hint,
  value,
  required = true,
}: {
  name: string;
  label: string;
  hint?: string;
  value?: string;
  required?: boolean;
}) {
  return (
    <FormField name={name} label={label} {...(hint ? { hint } : {})} required={required}>
      <Input inputMode="decimal" maxLength={24} autoComplete="off" defaultValue={value ?? ""} />
    </FormField>
  );
}
