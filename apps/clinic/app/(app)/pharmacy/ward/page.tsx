import { formatDateTime } from "@corex/core/dates";
import { longDay, personName, todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { BedDouble } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { AllergyBanner } from "@/components/patient-picker";
import { PharmacyTabs } from "@/components/pharmacy-tabs";
import { dayBounds, timeOf } from "@/lib/clinic";
import { requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { countText, groupBy, loadStock, pharmacyWards, type WardLine } from "@/lib/pharmacy";
import { medicineUse } from "@/lib/prescriptions";
import { PHARMACIST } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { bringToWard, undoMedicine } from "../actions";

export const metadata: Metadata = { title: "Medicines for the wards" };

type Props = { searchParams: Promise<{ ward?: string }> };

/** One round: how many of each medicine go to the ward. It lands on the bill of the stay. */
export default async function PharmacyWardPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(PHARMACIST);
  await requireFeature("pharmacy");
  await requireFeature("wards");
  const { timezone } = await getSettings();
  const today = todayIso(timezone);
  const [params, all, stock] = await Promise.all([
    searchParams,
    pharmacyWards(supabase),
    loadStock(supabase),
  ]);
  const wards = [...groupBy(all, (l) => l.ward_id)];
  const [id, lines] = wards.find(([w]) => w === params.ward) ?? wards[0] ?? [null, []];
  const patients = [...groupBy(lines, (l) => l.patient_id).values()];
  const itemOf = new Map(lines.map((l) => [l.item_id, l]));
  const brought = itemOf.size
    ? await supabase
        .from("dispensings")
        .select("id, item_id, quantity, given_at, medicines(name, form)")
        .eq("kind", "ward")
        .is("undone_at", null)
        .gte("given_at", dayBounds(today, timezone).start)
        .in("item_id", [...itemOf.keys()].slice(0, 200))
        .order("given_at", { ascending: false })
        .order("id")
        .limit(100)
        .then(rows)
    : [];
  const choices = stock.filter((m) => m.active);
  const number = new Map(lines.map((l, i) => [l.item_id, i]));
  return (
    <>
      <PageHeader title="Medicines for the wards" description={longDay(today)} />
      <PharmacyTabs active="ward" pharmacist wards />
      {wards.length > 1 ? (
        <nav aria-label="Ward" className="mb-5 flex flex-wrap gap-2">
          {wards.map(([w, of]) => (
            <Link
              key={w}
              href={`/pharmacy/ward?ward=${w}`}
              aria-current={w === id ? "page" : undefined}
              className={cn(
                buttonVariants({ variant: "secondary", size: "sm" }),
                w === id && "border-primary bg-tint text-primary-dark",
              )}
            >
              {of[0]?.ward_name}
            </Link>
          ))}
        </nav>
      ) : null}
      {id && lines[0] ? (
        <div className="flex flex-col gap-6">
          <Panel
            id="round"
            title={lines[0].ward_name}
            caption="Write how many you bring. Leave the others empty."
          >
            <ActionForm action={bringToWard} aria-label="Bring to the ward">
              <input type="hidden" name="id" value={crypto.randomUUID()} />
              <input type="hidden" name="ward_id" value={id} />
              {patients.map((of) => {
                const [p] = of;
                if (!p) return null;
                return (
                  <section
                    key={p.patient_id}
                    aria-label={personName(p)}
                    className="flex flex-col gap-3 border-b border-border pb-5"
                  >
                    <div>
                      <h3 className="font-display text-lg font-bold">{personName(p)}</h3>
                      <p className="text-[15px] text-muted">
                        Bed {p.bed_name}, {p.patient_number}
                      </p>
                    </div>
                    <AllergyBanner hasAllergies={p.has_allergies} notes={p.allergy_notes} />
                    {of.map((l) => (
                      <Line
                        key={l.item_id}
                        line={l}
                        n={number.get(l.item_id) ?? 0}
                        choices={choices}
                        timezone={timezone}
                      />
                    ))}
                  </section>
                );
              })}
              {lines.some((l) => l.has_allergies) ? (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 self-start">
                  <input
                    type="checkbox"
                    name="allergies_seen"
                    className="size-5 shrink-0 accent-primary"
                  />
                  <span className="font-semibold">I checked the allergies for these medicines</span>
                </label>
              ) : null}
              <div>
                <SubmitButton variant="accent" size="lg">
                  Brought to the ward
                </SubmitButton>
              </div>
            </ActionForm>
          </Panel>
          {brought.length ? (
            <Panel id="today" title="Brought today">
              <ul className="-my-2 flex flex-col divide-y divide-border">
                {brought.map((b) => {
                  const line = itemOf.get(b.item_id);
                  return (
                    <li
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {b.medicines?.name}, {countText(b.quantity ?? 0, b.medicines?.form ?? "")}
                        </p>
                        <p className="text-sm text-muted">
                          {line ? personName(line) : ""}, {timeOf(b.given_at ?? "", timezone)}
                        </p>
                      </div>
                      <ConfirmAction
                        action={undoMedicine}
                        fields={{ id: b.id }}
                        triggerLabel={
                          <>
                            Undo
                            <span className="sr-only">
                              : {b.medicines?.name}, {line ? personName(line) : ""}
                            </span>
                          </>
                        }
                        title="Take this back?"
                        description="Only when the medicine is back in your hands. It returns to the stock and leaves the bill."
                        confirmLabel="Take it back"
                        reasonLabel="Reason"
                      />
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ) : null}
        </div>
      ) : (
        <EmptyState
          icon={<BedDouble />}
          title="No medicine for a ward"
          description="When a doctor prescribes for a patient in a bed, it appears here."
        />
      )}
    </>
  );
}

function Line({
  line: l,
  n,
  choices,
  timezone,
}: {
  line: WardLine;
  n: number;
  choices: { id: string; name: string; in_stock: number }[];
  timezone: string;
}) {
  const times = (l.times ?? []).map((t) => t.slice(0, 5)).join(", ");
  return (
    <fieldset className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <legend className="sr-only">
        {l.medicine} for {personName(l)}
      </legend>
      <div className="min-w-0">
        <p className="font-semibold">{l.medicine}</p>
        <p className="text-[15px] text-ink-soft">
          {medicineUse({ ...l, days: null })}
          {times ? ` (${times})` : ""}
        </p>
        {l.note ? <p className="text-sm text-muted">{l.note}</p> : null}
        <p className="text-sm text-muted">
          {l.brought_at
            ? `Last brought: ${l.brought_quantity} on ${formatDateTime(l.brought_at, timezone)}`
            : "Nothing brought yet"}
        </p>
      </div>
      <input type="hidden" name={`item_${n}`} value={l.item_id} />
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
        <FormField name={`medicine_${n}`} label="From the stock">
          <Select defaultValue={l.medicine_id ?? ""}>
            <option value="">Choose from the stock</option>
            {choices.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.in_stock} left)
              </option>
            ))}
          </Select>
        </FormField>
        <FormField name={`quantity_${n}`} label="How many">
          <Input type="number" inputMode="numeric" min={1} max={10_000} />
        </FormField>
      </div>
    </fieldset>
  );
}
