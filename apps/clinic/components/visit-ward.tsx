import { formatDateTime } from "@corex/core/dates";
import { Section } from "@corex/product/components/section";
import { buttonVariants } from "@corex/ui/components/button";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { BedDouble } from "lucide-react";
import Link from "next/link";
import { askBed } from "@/app/(app)/wards/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { leavingText, type Stay, type Ward } from "@/lib/wards";

/** A bed for this patient: asked for from the visit, given by the front desk. */
export function VisitWard({
  encounterId,
  stays,
  wards,
  free,
  canAsk,
  timezone,
}: {
  encounterId: string;
  stays: Stay[];
  wards: Ward[];
  /** Free beds in each ward, so the doctor knows where there is room. */
  free: Map<string, number>;
  canAsk: boolean;
  timezone: string;
}) {
  const now = stays.some((s) => s.status === "waiting" || s.status === "in");
  return (
    <Section title="Wards" id="ward">
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-background p-5">
        {stays.length ? (
          <ul className="-my-3 flex flex-col divide-y divide-border">
            {stays.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <BedDouble aria-hidden="true" className="size-5 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {s.bed
                        ? `Bed ${s.bed.name}, ${s.bed.wards?.name ?? ""}`
                        : s.status === "waiting"
                          ? `Waiting for a bed, ${s.wards?.name ?? ""}`
                          : leavingText(s.leaving, true)}
                    </p>
                    <p className="text-sm text-muted">
                      {s.left_at && s.admitted_at
                        ? `${formatDateTime(s.admitted_at, timezone)} to ${formatDateTime(s.left_at, timezone)}`
                        : `Since ${formatDateTime(s.admitted_at ?? s.asked_at, timezone)}`}
                    </p>
                  </div>
                </div>
                <Link
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                  href={`/wards/${s.id}`}
                >
                  Open the stay
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        {now ? null : canAsk ? (
          <details>
            <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
              Ask for a bed
            </summary>
            <ActionForm action={askBed} aria-label="Ask for a bed" className="pt-2">
              <input type="hidden" name="encounter_id" value={encounterId} />
              <FormField name="ward_id" label="Ward" required>
                <Select defaultValue="">
                  <option value="">Choose the ward</option>
                  {wards.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}, {free.get(w.id) ?? 0} free
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField
                name="reason"
                label="Why the patient stays"
                hint="Only doctors and nurses read this."
                required
              >
                <Textarea rows={3} maxLength={500} />
              </FormField>
              <div>
                <SubmitButton variant="secondary" pendingLabel="Asking...">
                  Ask for a bed
                </SubmitButton>
              </div>
            </ActionForm>
          </details>
        ) : null}
      </div>
    </Section>
  );
}
