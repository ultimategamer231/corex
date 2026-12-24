import { randomUUID } from "node:crypto";
import { money, personName } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { METHODS } from "@/lib/clinic";
import { getSettings } from "@/lib/org";
import { BILLING } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { loadStay } from "@/lib/wards";
import { takeDeposit } from "../actions";

export const metadata: Metadata = { title: "Take a deposit" };

/** The cashier takes money when a patient gets a bed; it comes off the bill later. */
export default async function NewDepositPage({
  searchParams,
}: {
  searchParams: Promise<{ stay?: string }>;
}) {
  const { supabase } = await requireRoles(BILLING);
  const { stay: id } = await searchParams;
  if (!isUuid(id)) notFound();
  const [stay, settings, before] = await Promise.all([
    loadStay(supabase, id),
    getSettings(),
    supabase
      .from("deposits")
      .select("id, amount_minor, currency")
      .eq("admission_id", id)
      .eq("status", "confirmed")
      .is("returned_at", null)
      .order("created_at")
      .order("id")
      .limit(20)
      .then(rows),
  ]);
  if (!stay?.patients || !["waiting", "in"].includes(stay.status)) notFound();
  return (
    <>
      <PageHeader
        title="Take a deposit"
        description={`${personName(stay.patients)} (${stay.patients.patient_number}), ${stay.bed ? `bed ${stay.bed.name}` : "waiting for a bed"}`}
      />
      <ActionForm
        action={takeDeposit}
        resetOnSuccess={false}
        aria-label="Take a deposit"
        className="max-w-xl rounded-xl border border-border bg-background p-5"
      >
        {/* Made here, so a second press is the same deposit. */}
        <input type="hidden" name="id" value={randomUUID()} />
        <input type="hidden" name="admission_id" value={id} />
        {before.length ? (
          <p className="rounded-lg bg-surface-muted px-4 py-3 text-[15px]">
            Paid before: {before.map((d) => money(d.amount_minor, d.currency)).join(", ")}
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <FormField name="amount" label="Amount received" required>
            <Input inputMode="decimal" autoComplete="off" />
          </FormField>
          <FormField name="currency" label="Currency" required>
            <Select defaultValue={settings.baseCurrency}>
              <option value="USD">USD</option>
              <option value="LRD">LRD</option>
            </Select>
          </FormField>
        </div>
        <FormField name="method" label="Paid by" required>
          <Select defaultValue="cash">
            {Object.entries(METHODS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField
          name="reference"
          label="Reference"
          hint="From the mobile money or bank message. Leave it empty for cash."
        >
          <Input autoComplete="off" maxLength={60} />
        </FormField>
        <div className="flex flex-wrap gap-2">
          <SubmitButton variant="accent" pendingLabel="Saving...">
            The money is here
          </SubmitButton>
          <Link className={buttonVariants({ variant: "ghost" })} href="/billing#wards">
            Not now
          </Link>
        </div>
      </ActionForm>
    </>
  );
}
