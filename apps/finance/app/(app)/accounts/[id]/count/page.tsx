import { rows } from "@corex/product/queries";
import { todayIso } from "@corex/product/format";
import type { Metadata } from "next";
import { CountForm } from "@/components/bank/count-form";
import { PageHeader } from "@/components/page-head";
import { piecesOf } from "@/lib/bank/cash";
import { requireAccount } from "@/lib/bank/data";
import { getBusiness } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { words } from "@/words";

const W = words.bank;
export const metadata: Metadata = { title: W.count };

export default async function CountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ supabase, account }, business, settings] = await Promise.all([
    requireAccount(id, "cash"),
    getBusiness(),
    getSettings(),
  ]);
  const today = todayIso(settings.timezone);
  const books = rows(await supabase.rpc("balance_of", { p_account_id: id, p_day: today }));
  return (
    <>
      <PageHeader
        title={W.count}
        description={W.countAbout}
        back={{ href: `/accounts/${id}`, label: account.name }}
      />
      <CountForm
        id={crypto.randomUUID()}
        account={id}
        currency={account.currency}
        main={business.main_currency}
        country={business.country}
        today={today}
        books={Number(books)}
        pieces={piecesOf(account.currency)}
      />
    </>
  );
}
