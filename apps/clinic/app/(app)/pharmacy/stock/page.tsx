import { date, todayIso } from "@corex/product/format";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { cn } from "@corex/ui/lib/utils";
import { Pill, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MedicineForm } from "@/components/medicine-form";
import { PharmacyTabs } from "@/components/pharmacy-tabs";
import { StockTable } from "@/components/stock-table";
import { getFeatures, requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { byNeed, endsSoon, isLow, loadStock, SOON_DAYS, type Stock } from "@/lib/pharmacy";
import { PHARMACIST, PHARMACY_VIEW } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "All medicines" };

type Props = { searchParams: Promise<{ list?: string; q?: string }> };

const LISTS: { id: string; label: string; of: (m: Stock, today: string) => boolean }[] = [
  { id: "all", label: "In use", of: (m) => m.active },
  { id: "order", label: "To order", of: (m) => m.active && isLow(m) },
  {
    id: "soon",
    label: `Expire in ${SOON_DAYS} days`,
    of: (m, today) => endsSoon(m, today) || m.past_date > 0,
  },
  { id: "price", label: "No price yet", of: (m) => m.active && m.price_minor === null },
  { id: "count", label: "Count next", of: (m) => m.active },
  { id: "off", label: "Not in use", of: (m) => !m.active },
];

/** Every medicine with what is left. Rules: CLN-26 and CLN-27. */
export default async function StockPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(PHARMACY_VIEW);
  await requireFeature("pharmacy");
  const pharmacist = memberHas(member, PHARMACIST);
  const [{ timezone }, { on }, params, all] = await Promise.all([
    getSettings(),
    getFeatures(),
    searchParams,
    loadStock(supabase),
  ]);
  const today = todayIso(timezone);
  const lists = LISTS.filter((l) => l.id !== "count" || pharmacist);
  const list = lists.find((l) => l.id === params.list) ?? LISTS[0];
  const q = (params.q ?? "").trim().toLowerCase().slice(0, 80);
  const found = all.filter((m) => (list?.of(m, today) ?? true) && m.name.toLowerCase().includes(q));
  const shown =
    list?.id === "count"
      ? // Never counted first, then the longest ago.
        [...found].sort((a, b) => (a.counted_at ?? "").localeCompare(b.counted_at ?? ""))
      : list?.id === "all" && !q
        ? found
        : byNeed(found, today);
  const oldest = shown[0]?.counted_at;
  return (
    <>
      <PageHeader
        title="All medicines"
        actions={
          pharmacist ? (
            <Link className={buttonVariants({ variant: "accent" })} href="/pharmacy/delivery">
              <Plus aria-hidden="true" />
              Add a delivery
            </Link>
          ) : undefined
        }
      />
      <PharmacyTabs active="stock" pharmacist={pharmacist} wards={on.has("wards")} />
      <nav aria-label="Which medicines" className="mb-4 flex flex-wrap gap-2">
        {lists.map((l) => (
          <Link
            key={l.id}
            href={`/pharmacy/stock?list=${l.id}`}
            aria-current={l === list ? "page" : undefined}
            className={cn(
              buttonVariants({ variant: "secondary", size: "sm" }),
              l === list && "border-primary bg-tint text-primary-dark",
            )}
          >
            {l.label}
          </Link>
        ))}
      </nav>
      <form role="search" className="mb-5 flex max-w-xl gap-2" action="/pharmacy/stock">
        <input type="hidden" name="list" value={list?.id} />
        <Input
          type="search"
          name="q"
          defaultValue={params.q}
          aria-label="Find a medicine"
          placeholder="Name of the medicine"
        />
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      <div className="flex flex-col gap-6">
        {list?.id === "count" && shown.length ? (
          <p className="text-ink-soft">
            The ones that were not counted for the longest time stand first
            {oldest ? `: the first one was counted on ${date(oldest, timezone)}` : ""}. Open one to
            count it.
          </p>
        ) : null}
        {shown.length ? (
          <StockTable label="Medicines" stock={shown} today={today} prices />
        ) : (
          <EmptyState
            icon={<Pill />}
            title={q ? "No medicine found" : "Nothing here"}
            description={
              all.length
                ? "Look in another list."
                : "Add the first medicine below, then a delivery."
            }
          />
        )}
        <Panel
          id="add"
          title="Add a medicine"
          caption="With its strength, the way your doctors write it."
        >
          <MedicineForm />
        </Panel>
      </div>
    </>
  );
}
