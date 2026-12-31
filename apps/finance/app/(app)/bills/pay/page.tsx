import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Button } from "@corex/ui/components/button";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { CARD } from "@/components/card";
import { options } from "@/components/money/options";
import { PageHeader } from "@/components/page-head";
import { PayForm } from "@/components/selling/pay-form";
import { billName, loadOpenBills } from "@/lib/buying";
import { loadCounterparties } from "@/lib/finance";
import { offeredTaxes } from "@/lib/kept";
import { loadFormBasics, loadPlaces, usualPlace } from "@/lib/money-forms";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.buying;
const P = W.paying;
export const metadata: Metadata = { title: P.title };
type Props = { searchParams: Promise<{ supplier?: string; bill?: string }> };

export default async function PaySupplierPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(MANAGER);
  const { supplier = "", bill } = await searchParams;
  const people = (await loadCounterparties(supabase)).filter(
    (c) => c.id === supplier || (c.active && c.type !== "customer"),
  );
  const who = isUuid(supplier) ? people.find((c) => c.id === supplier) : undefined;
  const back = bill
    ? { href: `/bills/${bill}`, label: W.backTo }
    : { href: "/bills", label: W.backTo };
  if (!who)
    return (
      <>
        <PageHeader title={P.title} description={P.about} back={back} />
        <form method="get" className={`${CARD} flex max-w-xl flex-col gap-4 p-4 sm:p-6`}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="supplier">{P.who}</Label>
            <Select id="supplier" name="supplier" required defaultValue="">
              <option value="">{W.noSupplier}</option>
              {options(people)}
            </Select>
          </div>
          <div>
            <Button type="submit">{P.next}</Button>
          </div>
        </form>
      </>
    );
  const [open, places, basics, kept, usualTax] = await Promise.all([
    loadOpenBills(supabase, who.id),
    loadPlaces(supabase, true),
    loadFormBasics(),
    offeredTaxes(supabase),
    supabase.from("counterparties").select("kept_tax_id").eq("id", who.id).single().then(rows),
  ]);
  const bills = open.flatMap((o) =>
    o.id && o.currency
      ? [
          {
            id: o.id,
            name: billName(o.number),
            currency: o.currency,
            open: Number(o.open_minor),
            total: Number(o.total_minor),
            tax: Number(o.tax_minor),
            due: o.due_date ?? "",
            late: o.due_date !== null && o.due_date < basics.today,
          },
        ]
      : [],
  );
  const wanted = (bills.find((b) => b.id === bill) ?? bills[0])?.currency;
  const usual = await usualPlace(supabase, member.userId, places);
  const fits = places.filter((p) => p.currency === (wanted ?? basics.main) && !p.staff);
  return (
    <>
      <PageHeader title={P.title} description={who.name} back={back} />
      <PayForm
        {...basics}
        side="supplier"
        id={crypto.randomUUID()}
        customer={who.id}
        invoices={bills}
        first={bill}
        places={places}
        kept={kept}
        usualTax={usualTax.kept_tax_id ?? ""}
        place={fits.find((p) => p.id === usual)?.id ?? fits[0]?.id ?? usual}
      />
    </>
  );
}
