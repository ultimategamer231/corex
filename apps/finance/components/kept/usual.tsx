import { rows } from "@corex/product/queries";
import { Select } from "@corex/ui/components/select";
import { setSupplierTax } from "@/app/(app)/settings/kept-actions";
import { FormField } from "@/components/action-form";
import { CARD } from "@/components/card";
import { options } from "@/components/money/options";
import { DialogForm } from "@/components/settings/dialog-form";
import { getShow } from "@/lib/business";
import { offeredTaxes } from "@/lib/kept";
import { getSession, memberHas } from "@/lib/session";
import { MANAGER } from "@/lib/roles";
import { words } from "@/words";

const W = words.kept;

/** On the page of a supplier: the tax that is usually kept back from them (FIN-99). */
export async function UsualTax({ contact }: { contact: string }) {
  const { supabase, member } = await getSession();
  const [offered, own, show] = await Promise.all([
    offeredTaxes(supabase),
    supabase
      .from("counterparties")
      .select("kept_tax_id, kept_taxes(id, name, percent)")
      .eq("id", contact)
      .maybeSingle()
      .then(rows),
    getShow(),
  ]);
  const now = own?.kept_taxes;
  if (offered.length === 0 && !now) return null;
  const named = (t: { name: string; percent: number }) => W.usualIs(t.name, show.figure(t.percent));
  const list = offered.map((t) => ({ id: t.id, name: named(t) }));
  if (now && !list.some((t) => t.id === now.id)) list.unshift({ id: now.id, name: named(now) });
  return (
    <section className={`${CARD} p-4 sm:px-6`} aria-labelledby="usual-tax">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="usual-tax" className="text-[15px] font-semibold">
            {W.usual}
          </h2>
          <p className={now ? undefined : "text-muted"}>{now ? named(now) : W.usualNone}</p>
        </div>
        {memberHas(member, MANAGER) && offered.length > 0 ? (
          <DialogForm
            action={setSupplierTax}
            button={W.usualChange}
            named={W.usual}
            small
            title={W.usual}
          >
            <input type="hidden" name="contact" value={contact} />
            <FormField name="tax" label={W.tax}>
              <Select defaultValue={now?.id ?? ""}>
                <option value="">{W.chooseNone}</option>
                {options(list)}
              </Select>
            </FormField>
          </DialogForm>
        ) : null}
      </div>
    </section>
  );
}
