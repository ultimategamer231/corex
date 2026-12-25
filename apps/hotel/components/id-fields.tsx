import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { FormField } from "@/components/action-form";
import { ID_KINDS } from "@/lib/bookings";

/** Only while the hotel has switched ID numbers on (HOT-13). */
export function IdFields() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <FormField name="id_kind" label="ID">
        <Select defaultValue="national_id">
          {Object.entries(ID_KINDS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField
        name="id_number"
        label="ID number"
        hint="Every time somebody opens it is written down"
      >
        <Input autoComplete="off" maxLength={40} />
      </FormField>
    </div>
  );
}
