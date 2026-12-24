import { todayIso } from "@corex/product/format";
import { Panel } from "@corex/ui/components/dashboard";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Pill } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DeliveryForm } from "@/components/delivery-form";
import { shiftDay } from "@/lib/clinic";
import { requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { loadStock } from "@/lib/pharmacy";
import { PHARMACIST } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Add a delivery" };

type Props = { searchParams: Promise<{ medicine?: string }> };

export default async function DeliveryPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(PHARMACIST);
  await requireFeature("pharmacy");
  const [{ timezone }, { medicine }, stock] = await Promise.all([
    getSettings(),
    searchParams,
    loadStock(supabase),
  ]);
  const medicines = stock.filter((m) => m.active);
  return (
    <>
      <PageHeader
        title="Add a delivery"
        description="Write the date on every box. The medicine that ends first is given first."
        actions={
          <Link className={buttonVariants({ variant: "secondary" })} href="/pharmacy">
            Back to the pharmacy
          </Link>
        }
      />
      {medicines.length ? (
        <Panel id="delivery" title="What came">
          <DeliveryForm
            id={crypto.randomUUID()}
            medicines={medicines.map(({ id, name, form }) => ({ id, name, form }))}
            first={medicines.some((m) => m.id === medicine) ? medicine : undefined}
            tomorrow={shiftDay(todayIso(timezone), 1)}
          />
        </Panel>
      ) : (
        <EmptyState
          icon={<Pill />}
          title="No medicine is on the list yet"
          description="Add the medicines first, then what was delivered."
          action={
            <Link className={buttonVariants({ variant: "secondary" })} href="/pharmacy/stock#add">
              Add a medicine
            </Link>
          }
        />
      )}
    </>
  );
}
