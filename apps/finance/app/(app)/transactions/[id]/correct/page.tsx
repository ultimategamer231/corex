import { taxOf } from "@corex/core/pricing";
import { isUuid } from "@corex/product/ids";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MoneyForm } from "@/components/money/money-form";
import { MoveForm } from "@/components/money/move-forms";
import { PageHeader } from "@/components/page-head";
import { loadEntry, loadFormBasics, loadMoneyChoices, loadPlaces, typed } from "@/lib/money-forms";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.money;
export const metadata: Metadata = { title: W.forms.correct };

/** The same form with what was written down; saving cancels the old entry (FIN-12). */
export default async function CorrectPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(MANAGER);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const entry = await loadEntry(supabase, id);
  if (!entry) notFound();
  if (entry.status !== "posted" || entry.for_kind !== "direct") redirect(`/transactions/${id}`);
  const [basics, places] = await Promise.all([
    loadFormBasics(),
    loadPlaces(supabase, entry.kind !== "in"),
  ]);
  const { country, main } = basics;
  const shared = { ...basics, places, id: crypto.randomUUID() };
  const rate =
    entry.currency === main
      ? undefined
      : { rate: String(Number(entry.rate)), divides: entry.rate_divides };
  const head = (
    <PageHeader
      title={W.forms.correct}
      description={W.cancelAbout}
      back={{ href: `/transactions/${id}`, label: W.entry }}
    />
  );
  if (entry.kind === "transfer")
    return (
      <>
        {head}
        <MoveForm
          {...shared}
          corrects={{ id }}
          start={{
            from: entry.account_id,
            to: entry.to_account_id ?? "",
            amount: typed(entry.amount_minor, entry.currency, country),
            arrived: typed(entry.to_amount_minor, entry.to_currency, country),
            fee: typed(entry.fee_minor, entry.currency, country),
            date: entry.entry_date,
            memo: entry.memo ?? "",
            rate,
          }}
        />
      </>
    );
  const keep = [
    ...entry.parts.flatMap((p) => [p.account_id, p.tax_id ?? ""]),
    entry.contact_id ?? "",
  ];
  return (
    <>
      {head}
      <MoneyForm
        {...shared}
        {...await loadMoneyChoices(supabase, entry.kind, keep)}
        kind={entry.kind}
        corrects={{ id, photos: entry.money_files.length }}
        start={{
          account: entry.account_id,
          amount: typed(entry.amount_minor, entry.currency, country),
          parts: entry.parts.map((p) => ({
            account: p.account_id,
            amount: typed(p.amount_minor, entry.currency, country),
            tax: p.tax_id ?? "",
            // Only a tax that was typed: what is worked out changes with the amount.
            taxAmount:
              p.tax_id &&
              Number(taxOf(BigInt(p.amount_minor), String(p.tax_percent), true)) !== p.tax_minor
                ? typed(p.tax_minor, entry.currency, country)
                : "",
          })),
          person: entry.contact_id ?? "",
          date: entry.entry_date,
          memo: entry.memo ?? "",
          reference: entry.reference ?? "",
          rate,
        }}
      />
    </>
  );
}
