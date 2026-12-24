import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Receipt } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { ChargePicker } from "@/components/charge-picker";
import { groupCharges, loadOpenCharges } from "@/lib/charges";
import { PAYERS } from "@/lib/clinic";
import { getSettings } from "@/lib/org";
import { BILLING } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { refreshNights } from "@/lib/wards";
import { billCharges } from "../actions";

export const metadata: Metadata = { title: "Make a bill" };

/** What one patient owes for in one currency: choose what goes on this bill, and who pays. */
export default async function ChargesPage({
  searchParams,
}: {
  searchParams: Promise<{ patient?: string; currency?: string }>;
}) {
  const { supabase } = await requireRoles(BILLING);
  const { patient, currency } = await searchParams;
  if (!isUuid(patient)) notFound();
  const { timezone } = await getSettings();
  await refreshNights(supabase);
  const group = groupCharges(await loadOpenCharges(supabase, patient), false).find(
    (g) => g.currency === currency,
  );
  if (!group)
    return (
      <>
        <PageHeader title="Make a bill" />
        <EmptyState
          icon={<Receipt />}
          title="Nothing is left to bill"
          description="Everything for this patient is on a bill already."
        />
      </>
    );
  return (
    <>
      <PageHeader title="Make a bill" description={group.patient} />
      <ActionForm
        action={billCharges}
        resetOnSuccess={false}
        aria-label="Make a bill"
        className="max-w-3xl rounded-xl border border-border bg-background p-5"
      >
        <ChargePicker items={group.items} currency={group.currency} today={todayIso(timezone)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField name="payer_type" label="Who pays" required>
            <Select defaultValue="self">
              {Object.entries(PAYERS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField
            name="payer_name"
            label="Insurer or company"
            hint="Required unless the patient pays."
          >
            <Input autoComplete="off" />
          </FormField>
        </div>
        <div>
          <SubmitButton variant="accent" pendingLabel="Making the bill...">
            Make the bill
          </SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
