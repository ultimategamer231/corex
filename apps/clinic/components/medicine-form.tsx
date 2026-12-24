import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { saveMedicine } from "@/app/(app)/pharmacy/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import type { Stock } from "@/lib/pharmacy";

const FORMS = [
  "Tablet",
  "Capsule",
  "Bottle",
  "Sachet",
  "Tube",
  "Injection",
  "Suppository",
  "Inhaler",
  "Drops",
  "Piece",
];

/** A new medicine, or the details of one. The price is the Admin's. */
export function MedicineForm({ medicine }: { medicine?: Stock }) {
  return (
    <ActionForm
      action={saveMedicine}
      aria-label={medicine ? "Change this medicine" : "Add a medicine"}
    >
      {medicine ? <input type="hidden" name="id" value={medicine.id} /> : null}
      <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <FormField name="name" label="Medicine and strength" required>
          <Input
            autoComplete="off"
            maxLength={120}
            defaultValue={medicine?.name}
            placeholder="Amoxicillin 500 mg"
          />
        </FormField>
        <FormField name="form" label="One is a" required>
          <Select defaultValue={medicine?.form ?? "Tablet"}>
            {[...new Set([...FORMS, ...(medicine ? [medicine.form] : [])])].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </Select>
        </FormField>
        <FormField name="low_at" label="Order again at" required>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={1_000_000}
            defaultValue={medicine?.low_at ?? 20}
          />
        </FormField>
      </div>
      {medicine ? (
        <FormField
          name="active"
          label="In use"
          hint="Only a medicine with nothing left can be taken out of use."
          className="max-w-xs"
        >
          <Select defaultValue={medicine.active ? "yes" : "no"}>
            <option value="yes">Yes</option>
            <option value="no">No, not any more</option>
          </Select>
        </FormField>
      ) : null}
      <div>
        <SubmitButton variant="secondary">{medicine ? "Save" : "Add the medicine"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
