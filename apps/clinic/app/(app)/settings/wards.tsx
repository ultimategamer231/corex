import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import Link from "next/link";
import type * as React from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import type { Session } from "@/lib/session";
import { addBeds, saveBed, saveDayStay, saveWard, setWardActive } from "./ward-actions";

type Night = { id: string; name: string; price_minor: number; currency: string; active: boolean };
type Bed = { id: string; name: string; ward_id: string; active: boolean };
const compare = new Intl.Collator("en", { numeric: true }).compare;

/** The wards, their beds and what a night costs. */
export async function WardSettings({
  session: { supabase },
  on,
  demo,
}: {
  session: Session;
  on: boolean;
  demo: boolean;
}) {
  const [wards, beds, nights, rules] = await Promise.all([
    supabase
      .from("wards")
      .select("id, name, night_service_id, active")
      .order("active", { ascending: false })
      .order("created_at")
      .order("id")
      .then(rows),
    selectAll<Bed>((from, to) =>
      supabase.from("beds").select("id, name, ward_id, active").order("id").range(from, to),
    ),
    supabase
      .from("services")
      .select("id, name, price_minor, currency, active")
      .eq("kind", "night")
      .order("name")
      .order("id")
      .then(rows),
    supabase.from("clinic_rules").select("day_stay_night").maybeSingle().then(rows),
  ]);
  const locked = demo || !on;
  return (
    <div className="flex flex-col gap-4">
      {on ? null : <Alert tone="warning">Wards and beds is switched off under Features.</Alert>}
      {nights.length === 0 ? (
        <Alert tone="info">
          Add what a night costs under{" "}
          <Link className="font-bold underline" href="/settings?tab=prices">
            Price list
          </Link>{" "}
          first, with the kind Night in a ward. A ward without a price is free.
        </Alert>
      ) : null}
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {wards.map((w) => {
          const own = beds
            .filter((b) => b.ward_id === w.id)
            .sort((a, b) => compare(a.name, b.name));
          return (
            <Panel
              key={w.id}
              id={`ward-${w.id}`}
              title={w.name}
              caption={`${own.filter((b) => b.active).length} beds`}
            >
              {w.active ? null : (
                <p>
                  <Badge variant="neutral">Closed</Badge>
                </p>
              )}
              <ul aria-label={`Beds of ${w.name}`} className="flex flex-wrap gap-2">
                {own.map((b) => (
                  <li key={b.id}>
                    <Badge variant={b.active ? "brand" : "neutral"}>
                      {b.name}
                      {b.active ? "" : ", not used"}
                    </Badge>
                  </li>
                ))}
              </ul>
              {locked ? (
                <p className="text-ink-soft">{nightText(nights, w.night_service_id)}</p>
              ) : (
                <>
                  <ActionForm action={saveWard} resetOnSuccess={false} aria-label={w.name}>
                    <input type="hidden" name="id" value={w.id} />
                    <input type="hidden" name="active" value={w.active ? "yes" : "no"} />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField name="name" label="Name" required>
                        <Input defaultValue={w.name} maxLength={60} autoComplete="off" />
                      </FormField>
                      <FormField name="night_service_id" label="One night costs">
                        <NightSelect nights={nights} value={w.night_service_id} />
                      </FormField>
                    </div>
                    <div>
                      <SubmitButton variant="secondary">
                        Save<span className="sr-only"> {w.name}</span>
                      </SubmitButton>
                    </div>
                  </ActionForm>
                  {w.active ? (
                    <details>
                      <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
                        Add or change beds<span className="sr-only"> in {w.name}</span>
                      </summary>
                      <div className="flex flex-col gap-5 pt-2">
                        <ActionForm action={addBeds} aria-label={`Add beds to ${w.name}`}>
                          <input type="hidden" name="ward_id" value={w.id} />
                          <div className="grid grid-cols-2 gap-4">
                            <FormField
                              name="letters"
                              label="Letters"
                              hint="W gives W1, W2"
                              required
                            >
                              <Input
                                maxLength={4}
                                autoComplete="off"
                                defaultValue={/^[A-Za-z]+/.exec(own.at(-1)?.name ?? "")?.[0] ?? ""}
                              />
                            </FormField>
                            <FormField name="count" label="How many" hint="1 to 50" required>
                              <Input inputMode="numeric" autoComplete="off" />
                            </FormField>
                          </div>
                          <div>
                            <SubmitButton variant="secondary">Add beds</SubmitButton>
                          </div>
                        </ActionForm>
                        {own.length ? (
                          <ActionForm action={saveBed} aria-label={`Change a bed in ${w.name}`}>
                            <FormField name="id" label="Bed" required>
                              <Select defaultValue="">
                                <option value="">Choose a bed</option>
                                {own.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.name}
                                  </option>
                                ))}
                              </Select>
                            </FormField>
                            <div className="grid grid-cols-2 gap-4">
                              <FormField name="name" label="Name" required>
                                <Input maxLength={12} autoComplete="off" />
                              </FormField>
                              <FormField name="used" label="In use" required>
                                <Select defaultValue="yes">
                                  <option value="yes">Yes</option>
                                  <option value="no">No, broken or gone</option>
                                </Select>
                              </FormField>
                            </div>
                            <div>
                              <SubmitButton variant="secondary">Save the bed</SubmitButton>
                            </div>
                          </ActionForm>
                        ) : null}
                      </div>
                    </details>
                  ) : null}
                  <div>
                    <ConfirmAction
                      action={setWardActive}
                      fields={{
                        id: w.id,
                        name: w.name,
                        night_service_id: w.night_service_id ?? "",
                        active: w.active ? "no" : "yes",
                      }}
                      triggerLabel={w.active ? `Close ${w.name}` : `Open ${w.name} again`}
                      title={w.active ? `Close ${w.name}?` : `Open ${w.name} again?`}
                      description={
                        w.active
                          ? "Nobody can get a bed there any more. Past stays keep it."
                          : "Its beds can be given to patients again."
                      }
                      confirmLabel={w.active ? "Close the ward" : "Open again"}
                      variant={w.active ? "danger" : "primary"}
                    />
                  </div>
                </>
              )}
            </Panel>
          );
        })}
        {locked ? null : (
          <Panel id="new-ward" title="Add a ward">
            <ActionForm action={saveWard} aria-label="Add a ward">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField name="name" label="Name" hint="For example Women's ward" required>
                  <Input maxLength={60} autoComplete="off" />
                </FormField>
                <FormField
                  name="night_service_id"
                  label="One night costs"
                  hint="From the price list"
                >
                  <NightSelect nights={nights} value={null} />
                </FormField>
              </div>
              <div>
                <SubmitButton>Add the ward</SubmitButton>
              </div>
            </ActionForm>
          </Panel>
        )}
        <Panel
          id="day-stay"
          title="Leaving on the same day"
          caption="Somebody who gets a bed in the morning and goes home in the evening."
        >
          <ActionForm
            action={saveDayStay}
            resetOnSuccess={false}
            aria-label="Leaving on the same day"
          >
            <FormField name="night" label="What they pay" required>
              <Select
                defaultValue={rules?.day_stay_night === false ? "no" : "yes"}
                disabled={locked}
              >
                <option value="yes">One night</option>
                <option value="no">Nothing for the bed</option>
              </Select>
            </FormField>
            {locked ? null : (
              <div>
                <SubmitButton variant="secondary">Save the rule</SubmitButton>
              </div>
            )}
          </ActionForm>
        </Panel>
      </div>
    </div>
  );
}

const nightText = (nights: Night[], id: string | null) => {
  const n = nights.find((x) => x.id === id);
  return n ? `${n.name}: ${money(n.price_minor, n.currency)}` : "Staying here costs nothing.";
};

function NightSelect({
  nights,
  value,
  ...props
}: { nights: Night[]; value: string | null } & Omit<
  React.ComponentProps<typeof Select>,
  "value" | "children"
>) {
  return (
    <Select defaultValue={value ?? ""} {...props}>
      <option value="">Nothing</option>
      {nights
        .filter((n) => n.active || n.id === value)
        .map((n) => (
          <option key={n.id} value={n.id}>
            {n.name}, {money(n.price_minor, n.currency)}
          </option>
        ))}
    </Select>
  );
}
