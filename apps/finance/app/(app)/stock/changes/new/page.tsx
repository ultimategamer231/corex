import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { StockChangeForm } from "@/components/stock/change-form";
import { getBusiness } from "@/lib/business";
import { loadLabels } from "@/lib/labels";
import { getSettings } from "@/lib/org";
import { loadGoods } from "@/lib/stock";
import { requireStockPage } from "@/lib/stock-access";
import { CHANGE_KINDS, isChangeKind } from "@/lib/stock-schema";
import { words } from "@/words";

const W = words.stock;
export const metadata: Metadata = { title: W.changes.add };
type Props = { searchParams: Promise<{ kind?: string; item?: string }> };

export default async function NewChangePage({ searchParams }: Props) {
  const { supabase, keeps, office } = await requireStockPage();
  if (!keeps) redirect("/stock/changes");
  const [query, settings, business, labels, costs] = await Promise.all([
    searchParams,
    getSettings(),
    getBusiness(),
    loadLabels(supabase),
    office
      ? supabase
          .from("chart_accounts")
          .select("id, name, key")
          .eq("type", "cost")
          .eq("active", true)
          .order("name")
          .limit(1000)
          .then(rows)
      : [],
  ]);
  const today = todayIso(settings.timezone);
  const goods = await loadGoods(supabase, today, false);
  if (goods.length === 0) redirect("/stock");
  const kinds = office ? [...CHANGE_KINDS] : (["lost"] as const).slice();
  const kind = office && isChangeKind(query.kind) ? query.kind : "lost";
  return (
    <>
      <PageHeader
        title={kind === "start" ? W.changes.formStart : W.changes.form}
        back={{ href: "/stock/changes", label: W.tabs.changes }}
      />
      <StockChangeForm
        id={crypto.randomUUID()}
        kinds={kinds}
        start={{ kind, item: goods.find((g) => g.id === query.item)?.id ?? "" }}
        goods={goods.map(({ id, name }) => ({ id, name }))}
        // What was bought to sell and used here counts there when nobody chooses.
        categories={costs
          .sort((a, b) => Number(b.key === "goods_sold") - Number(a.key === "goods_sold"))
          .map(({ id, name }) => ({ id, name }))}
        labels={labels}
        currency={business.main_currency}
        country={business.country}
        today={today}
      />
    </>
  );
}
