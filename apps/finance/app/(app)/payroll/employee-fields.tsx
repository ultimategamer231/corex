import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { FormField } from "@/components/action-form";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.payroll;

export type EmployeeValues = {
  first_name: string;
  last_name: string;
  employee_number: string;
  position: string | null;
  department: string | null;
  start_date: string;
  end_date: string | null;
  tax_number: string | null;
  social_number: string | null;
  currency: string;
  base_salary: string;
  payment_method: string;
};

/** The same for somebody who only reads. */
export function EmployeeFacts({
  e,
  show,
}: {
  e: Omit<EmployeeValues, "base_salary"> & { base_salary_minor: number };
  show: Show;
}) {
  const facts: [string, string | null][] = [
    [W.position, e.position],
    [W.department, e.department],
    [W.started, show.day(e.start_date)],
    [W.ended, e.end_date ? show.day(e.end_date) : null],
    [W.taxNumber, e.tax_number],
    [W.socialNumber, e.social_number],
    [W.salary, show.money(e.base_salary_minor, e.currency)],
    [W.method, W.methods[e.payment_method as keyof typeof W.methods]],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {facts.flatMap(([label, value]) =>
        value ? (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="font-medium break-words">{value}</dd>
          </div>
        ) : (
          []
        ),
      )}
    </dl>
  );
}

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
      <FormField name="end_date" label={W.ended} hint={W.endedHint}>
        <Input type="date" defaultValue={e?.end_date ?? ""} />
      </FormField>
      <FormField name="tax_number" label={W.taxNumber}>
        <Input maxLength={40} autoComplete="off" defaultValue={e?.tax_number ?? ""} />
      </FormField>
      <FormField name="social_number" label={W.socialNumber}>
        <Input maxLength={40} autoComplete="off" defaultValue={e?.social_number ?? ""} />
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
    </div>
  );
}
