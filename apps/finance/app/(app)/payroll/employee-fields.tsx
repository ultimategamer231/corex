import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { FormField } from "@/components/action-form";
import { words } from "@/words";

const W = words.payroll;

export type EmployeeValues = {
  first_name: string;
  last_name: string;
  employee_number: string;
  position: string | null;
  department: string | null;
  start_date: string;
  currency: string;
  base_salary: string;
  payment_method: string;
  bank_or_wallet_ref: string | null;
};

/** The employee form fields, shared by the add and edit forms. */
export function EmployeeFields({ e, currencies }: { e?: EmployeeValues; currencies: string[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField name="first_name" label={W.firstName} required>
        <Input defaultValue={e?.first_name} />
      </FormField>
      <FormField name="last_name" label={W.lastName} required>
        <Input defaultValue={e?.last_name} />
      </FormField>
      <FormField name="employee_number" label={W.number} required>
        <Input defaultValue={e?.employee_number} />
      </FormField>
      <FormField name="start_date" label={W.started} required>
        <Input type="date" defaultValue={e?.start_date} />
      </FormField>
      <FormField name="position" label={W.position}>
        <Input defaultValue={e?.position ?? ""} />
      </FormField>
      <FormField name="department" label={W.department}>
        <Input defaultValue={e?.department ?? ""} />
      </FormField>
      <FormField name="currency" label={W.currency} required>
        <Select defaultValue={e?.currency ?? currencies[0]}>
          {currencies.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField name="base_salary" label={W.salary} required>
        <Input inputMode="decimal" defaultValue={e?.base_salary} />
      </FormField>
      <FormField name="payment_method" label={W.method} required>
        <Select defaultValue={e?.payment_method ?? "bank"}>
          {Object.entries(W.methods).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField name="bank_or_wallet_ref" label={W.reference}>
        <Input defaultValue={e?.bank_or_wallet_ref ?? ""} />
      </FormField>
    </div>
  );
}
