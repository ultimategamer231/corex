import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { OrderForm } from "@/components/order-form";
import { requireFeature } from "@/lib/feature-state";
import { getOrderForm } from "@/lib/order-data";
import { BAR, DESK, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { settleOrder } from "../actions";

export const metadata: Metadata = { title: "New bill" };

export default async function NewOrderPage() {
  const { member } = await requireRoles([...OFFICE, ...BAR]);
  await requireFeature("restaurant");
  const form = await getOrderForm();
  return (
    <>
      <PageHeader title="New bill" description="Press what the guests want, then how it is paid" />
      <OrderForm action={settleOrder} {...form} mayLook={memberHas(member, DESK)} />
    </>
  );
}
