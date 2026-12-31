import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SpreadForm } from "@/components/costs/spread-form";
import { PageHeader } from "@/components/page-head";
import { NothingYet } from "@/components/selling/list";
import { forInput } from "@/lib/amounts";
import { getBusiness, getShow } from "@/lib/business";
import { sourceHref, type SpreadSource } from "@/lib/costs";
import { requirePartPage } from "@/lib/part-page";
import { words } from "@/words";

const W = words.costs;
export const metadata: Metadata = { title: W.add };
type Props = { searchParams: Promise<{ kind?: string; id?: string }> };

export default async function SpreadCostPage({ searchParams }: Props) {
  const { supabase, office } = await requirePartPage("spreading");
  const { kind, id = "" } = await searchParams;
  if (!office || !isUuid(id) || (kind !== "bill" && kind !== "money")) notFound();
  const from: SpreadSource = kind;
  const [business, show, open, about] = await Promise.all([
    getBusiness(),
    getShow(),
    supabase.rpc("spreadable", { p_source_kind: from, p_source_id: id }).then(rows),
    from === "bill"
      ? supabase
          .from("bills")
          .select("day:booked_on, counterparties(name)")
          .eq("id", id)
          .maybeSingle()
          .then(rows)
          .then((b) => (b ? { day: b.day, name: b.counterparties?.name ?? "" } : null))
      : supabase
          .from("money_entries")
          .select("day:entry_date, name:memo")
          .eq("id", id)
          .maybeSingle()
          .then(rows),
  ]);
  if (!about) notFound();
  const { main_currency: main, country } = business;
  const left = open.filter((o) => o.open_minor > 0);
  const back = {
    href: sourceHref(from, id),
    label: from === "bill" ? W.fromBill : W.fromMoney,
  };
  return (
    <>
      <PageHeader title={W.add} description={W.addAbout} back={back} />
      {left.length === 0 ? (
        <NothingYet title={W.nothingLeft} about={W.noneAbout} />
      ) : (
        <SpreadForm
          id={crypto.randomUUID()}
          kind={from}
          source={id}
          name={about.name ?? ""}
          first={(about.day ?? "").slice(0, 7)}
          open={left.map((o) => ({
            account: o.account_id,
            label: W.openOf(o.name, show.money(o.open_minor, main)),
            amount: forInput(o.open_minor, main, country),
          }))}
          main={main}
          country={country}
        />
      )}
    </>
  );
}
