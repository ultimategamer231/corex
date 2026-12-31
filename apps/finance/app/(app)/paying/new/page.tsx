import { isUuid } from "@corex/product/ids";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CARD } from "@/components/card";
import { options, withCurrency } from "@/components/money/options";
import { PageHeader } from "@/components/page-head";
import { RunForm } from "@/components/paying/run-form";
import { NothingYet } from "@/components/selling/list";
import { loadAccounts, loadCategories } from "@/lib/finance";
import { offeredTaxes } from "@/lib/kept";
import { loadFormBasics } from "@/lib/money-forms";
import { loadPayable, requirePaying } from "@/lib/paying";
import { words } from "@/words";

const W = words.paying;
export const metadata: Metadata = { title: W.add };
type Props = { searchParams: Promise<{ account?: string; payroll?: string; bill?: string }> };

/** First the account, because a run pays in its currency; then what to pay. */
export default async function NewRunPage({ searchParams }: Props) {
  const { supabase, change } = await requirePaying();
  if (!change) notFound();
  const { account, payroll, bill } = await searchParams;
  const places = (await loadAccounts(supabase)).filter((a) => a.active);
  const back = { href: "/paying", label: W.title };
  const from = isUuid(account ?? "") ? places.find((p) => p.id === account) : undefined;
  if (!from)
    return (
      <>
        <PageHeader title={W.add} description={W.about} back={back} />
        {places.length === 0 ? (
          <NothingYet title={W.noAccount} about={W.accountAbout}>
            <Link className={buttonVariants({ variant: "accent" })} href="/accounts">
              {words.menu.pages.accounts}
            </Link>
          </NothingYet>
        ) : (
          <form method="get" className={`${CARD} flex max-w-xl flex-col gap-4 p-4 sm:p-6`}>
            {payroll ? <input type="hidden" name="payroll" value={payroll} /> : null}
            {bill ? <input type="hidden" name="bill" value={bill} /> : null}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="account">{W.account}</Label>
              <Select id="account" name="account" required defaultValue="">
                <option value="">{W.chooseAccount}</option>
                {options(places.map((p) => ({ id: p.id, name: withCurrency(p) })))}
              </Select>
              <p className="text-sm text-muted">{W.accountAbout}</p>
            </div>
            <div>
              <Button type="submit">{W.next}</Button>
            </div>
          </form>
        )}
      </>
    );
  const [basics, payable, categories, taxes] = await Promise.all([
    loadFormBasics(),
    loadPayable(supabase, from),
    loadCategories(supabase),
    offeredTaxes(supabase),
  ]);
  const costs = categories.filter((c) => c.type === "cost" && c.active);
  const chosen = Object.fromEntries(
    payable.bills.flatMap((b) => (b.id === bill && b.ready === "yes" ? [[b.id, b.open]] : [])),
  );
  return (
    <>
      <PageHeader title={W.add} description={withCurrency(from)} back={back} />
      <RunForm
        id={crypto.randomUUID()}
        account={{ id: from.id, currency: from.currency }}
        country={basics.country}
        day={basics.today}
        costs={costs.map(({ id, name }) => ({ id, name }))}
        category={costs.find((c) => c.key === "salaries")?.id ?? ""}
        {...payable}
        taxes={taxes}
        chosen={chosen}
        slips={payable.salaries
          .filter((s) => s.payroll === payroll && s.ready === "yes")
          .map((s) => s.id)}
      />
    </>
  );
}
