import { isUuid } from "@corex/product/ids";
import { Button } from "@corex/ui/components/button";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { CARD } from "@/components/card";
import { options } from "@/components/money/options";
import { PageHeader } from "@/components/page-head";
import { PayForm } from "@/components/selling/pay-form";
import { loadCounterparties } from "@/lib/finance";
import { invoiceName } from "@/lib/invoice-name";
import { loadFormBasics, loadPlaces, usualPlace } from "@/lib/money-forms";
import { loadOpenInvoices, requireSelling } from "@/lib/selling";
import { words } from "@/words";

const W = words.selling;
export const metadata: Metadata = { title: W.pay.title };
type Props = { searchParams: Promise<{ customer?: string; invoice?: string }> };

export default async function PayPage({ searchParams }: Props) {
  const { supabase, member } = await requireSelling();
  const { customer = "", invoice } = await searchParams;
  const people = (await loadCounterparties(supabase)).filter(
    (c) => c.id === customer || (c.active && c.type !== "vendor"),
  );
  const who = isUuid(customer) ? people.find((c) => c.id === customer) : undefined;
  const back = invoice
    ? { href: `/invoices/${invoice}`, label: words.papers.invoice }
    : { href: "/invoices", label: W.backTo };
  if (!who)
    return (
      <>
        <PageHeader title={W.pay.title} description={W.pay.about} back={back} />
        <form method="get" className={`${CARD} flex max-w-xl flex-col gap-4 p-4 sm:p-6`}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="customer">{W.pay.chooseCustomer}</Label>
            <Select id="customer" name="customer" required defaultValue="">
              <option value="">{W.noCustomer}</option>
              {options(people)}
            </Select>
          </div>
          <div>
            <Button type="submit">{W.pay.next}</Button>
          </div>
        </form>
      </>
    );
  const [open, places, basics] = await Promise.all([
    loadOpenInvoices(supabase, who.id),
    loadPlaces(supabase, false),
    loadFormBasics(),
  ]);
  const invoices = open.flatMap((o) =>
    o.id && o.currency
      ? [
          {
            id: o.id,
            name: invoiceName(o),
            currency: o.currency,
            open: Number(o.open_minor),
            due: o.due_date ?? "",
            late: o.due_date !== null && o.due_date < basics.today,
          },
        ]
      : [],
  );
  const wanted = (invoices.find((i) => i.id === invoice) ?? invoices[0])?.currency;
  const usual = await usualPlace(supabase, member.userId, places);
  const fits = places.filter((p) => p.currency === (wanted ?? basics.main));
  return (
    <>
      <PageHeader title={W.pay.title} description={who.name} back={back} />
      <PayForm
        {...basics}
        id={crypto.randomUUID()}
        customer={who.id}
        invoices={invoices}
        first={invoice}
        places={places}
        place={fits.find((p) => p.id === usual)?.id ?? fits[0]?.id ?? usual}
      />
    </>
  );
}
