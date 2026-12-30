import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmAction } from "@/components/action-form";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { StartingForm } from "@/components/starting/starting-form";
import { getBusiness, getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { knownStart, loadStart, loadStartingAccounts } from "@/lib/starting-data";
import { words } from "@/words";
import { takeBackStart } from "./actions";

const W = words.starting;
export const metadata: Metadata = { title: W.title };

/** Where the business stood on the first day of these books (FIN-13). */
export default async function StartingBalancesPage() {
  const { supabase } = await requireRoles(MANAGER);
  const [business, show, settings, start] = await Promise.all([
    getBusiness(),
    getShow(),
    getSettings(),
    loadStart(supabase),
  ]);
  const head = (
    <PageHeader
      title={W.title}
      description={W.about(show.longDay(business.books_start))}
      back={{ href: "/chart", label: W.back }}
    />
  );
  if (start)
    return (
      <>
        {head}
        <Card className="max-w-2xl p-4 sm:p-6">
          <h2 className="font-display text-[19px] font-bold">{W.done}</h2>
          <p className="mt-1 text-muted">{W.doneOn(show.longDay(business.books_start))}</p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <Link
              href={`/journal/${start.entry_id}`}
              className={buttonVariants({ variant: "secondary" })}
            >
              {W.seeEntry}
            </Link>
            <ConfirmAction
              action={takeBackStart}
              fields={{ id: start.id }}
              triggerLabel={W.takeBack}
              title={W.takeBackAsk}
              description={W.takeBackAbout}
              confirmLabel={W.takeBack}
              reasonLabel={W.reason}
            />
          </div>
        </Card>
      </>
    );
  const main = business.main_currency;
  const [accounts, known] = await Promise.all([
    loadStartingAccounts(supabase),
    knownStart(supabase, { main, country: business.country }),
  ]);
  const label = (a: { id: string; code: string; name: string; currency: string | null }) => ({
    id: a.id,
    label: `${a.code} ${a.name}`,
    currency: a.currency,
  });
  return (
    <>
      {head}
      <StartingForm
        id={crypto.randomUUID()}
        accounts={accounts.offered.map(label)}
        opening={accounts.opening && label(accounts.opening)}
        currencies={[...new Set<string>([main, ...settings.enabledCurrencies])]}
        known={known}
        context={{
          main,
          country: business.country,
          day: business.books_start,
          customers: accounts.customers,
          suppliers: accounts.suppliers,
        }}
      />
    </>
  );
}
