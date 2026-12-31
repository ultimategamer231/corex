import { todayIso } from "@corex/product/format";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { StockCountForm } from "@/components/stock/count-form";
import { getBusiness } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { loadGoods } from "@/lib/stock";
import { requireStockPage } from "@/lib/stock-access";
import { words } from "@/words";

const W = words.stock;
export const metadata: Metadata = { title: W.counts.add };

export default async function NewCountPage() {
  const { supabase, keeps } = await requireStockPage();
  const [settings, business] = await Promise.all([getSettings(), getBusiness()]);
  const today = todayIso(settings.timezone);
  const goods = await loadGoods(supabase, today, false);
  if (!keeps || goods.length === 0) redirect("/stock");
  return (
    <>
      <PageHeader
        title={W.counts.add}
        description={W.counts.about}
        back={{ href: "/stock/counts", label: W.tabs.counts }}
      />
      <StockCountForm
        id={crypto.randomUUID()}
        goods={goods.map(({ id, name, code, unit, quantity }) => ({
          id,
          name,
          code,
          unit,
          quantity,
        }))}
        country={business.country}
        today={today}
      />
    </>
  );
}
