import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Section } from "@corex/product/components/section";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Printer } from "lucide-react";
import { prescribe, stopMedicine } from "@/app/(app)/encounters/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { AllergyBanner } from "@/components/patient-picker";
import { type Medicine, medicineUse } from "@/lib/prescriptions";

const HOW_OFTEN = [
  "Once a day",
  "Morning and evening",
  "Three times a day",
  "Every 6 hours",
  "Every 8 hours",
  "At night",
  "Before meals",
  "Only when needed",
];

/**
 * The medicines of a visit as a list. The allergies stand in red above the form, and with any
 * on record every medicine needs its own tick (CLN-28).
 */
export function VisitPrescription({
  encounterId,
  medicines,
  names,
  open,
  allergies,
}: {
  encounterId: string;
  medicines: Medicine[];
  /** Names written before, to choose from while typing. */
  names: string[];
  open: boolean;
  allergies: { has: boolean; notes: string | null };
}) {
  const shown = medicines.filter((m) => !m.stopped_at);
  return (
    <Section title="Prescription" id="prescription">
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-background p-5">
        {shown.length === 0 ? (
          <p className="text-muted">No medicine in this visit.</p>
        ) : (
          <>
            <ul className="-mt-3 flex flex-col divide-y divide-border">
              {shown.map((m) => (
                <li key={m.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="font-semibold">{m.medicine}</p>
                    <p className="text-sm text-ink-soft">{medicineUse(m)}</p>
                    {m.note ? <p className="text-sm text-muted">{m.note}</p> : null}
                  </div>
                  <ConfirmAction
                    action={stopMedicine}
                    fields={{ id: m.id }}
                    triggerLabel={
                      <>
                        Take off<span className="sr-only">: {m.medicine}</span>
                      </>
                    }
                    title="Take this medicine off?"
                    description={`${m.medicine}, ${medicineUse(m)}. It stays in the history with your reason.`}
                    confirmLabel="Take off"
                    reasonLabel="Reason"
                  />
                </li>
              ))}
            </ul>
            <a
              className={buttonVariants({
                variant: "secondary",
                size: "sm",
                className: "self-start",
              })}
              href={`/encounters/${encounterId}/prescription`}
              target="_blank"
              rel="noreferrer"
            >
              <Printer aria-hidden="true" />
              Print the prescription
              <span className="sr-only"> (opens a new tab)</span>
            </a>
          </>
        )}
        {open ? (
          <ActionForm
            action={prescribe}
            aria-label="Add a medicine"
            className="border-t border-border pt-4"
          >
            <input type="hidden" name="encounter_id" value={encounterId} />
            <AllergyBanner hasAllergies={allergies.has} notes={allergies.notes} />
            <FormField
              name="medicine"
              label="Medicine and strength"
              hint="For example Paracetamol 500 mg."
              required
            >
              <Input autoComplete="off" list="medicine-names" maxLength={120} />
            </FormField>
            <datalist id="medicine-names">
              {names.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField name="dose" label="How much" hint="For example 2 tablets." required>
                <Input autoComplete="off" maxLength={80} />
              </FormField>
              <FormField name="how_often" label="How often" required>
                <Input autoComplete="off" list="how-often" maxLength={80} />
              </FormField>
              <FormField name="days" label="For how many days" hint="Empty: until told otherwise.">
                <Input type="number" inputMode="numeric" min={1} max={365} />
              </FormField>
              <FormField name="note" label="Note for the patient">
                <Input autoComplete="off" maxLength={300} />
              </FormField>
            </div>
            <datalist id="how-often">
              {HOW_OFTEN.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            {allergies.has ? (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 self-start">
                <input
                  type="checkbox"
                  name="allergies_seen"
                  className="size-5 shrink-0 accent-primary"
                />
                <span className="font-semibold">I checked the allergies for this medicine</span>
              </label>
            ) : null}
            <div>
              <SubmitButton variant="secondary">Add the medicine</SubmitButton>
            </div>
          </ActionForm>
        ) : null}
      </div>
    </Section>
  );
}
