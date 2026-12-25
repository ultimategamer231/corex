import type { Currency } from "@corex/core/money";
import { isUuid } from "@corex/product/ids";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Back } from "@/components/bits";
import { PayForm } from "@/components/pay-form";
import { must } from "@/lib/action";
import { getBill, getRate } from "@/lib/bill";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { takePayment } from "../../actions";

export const metadata: Metadata = { title: "Take a payment" };

export default async function PayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ leaving?: string }>;
}) {
  const { supabase } = await requireRoles(DESK);
  const { id } = await params;
  const { leaving } = await searchParams;
  if (!isUuid(id) || (leaving && !isUuid(leaving))) notFound();
  must(await supabase.rpc("catch_up"));
  const [bill, rate] = await Promise.all([getBill(id), getRate()]);
  if (!bill) notFound();
  return (
    <>
      <Back href={leaving ? `/check-out/${leaving}` : `/bills/${id}`}>
        {leaving ? "Check-out" : "Bill"}
      </Back>
      <PageHeader
        title="Take a payment"
        description={`${bill.guest_name}, ${bill.room_numbers?.includes(",") ? "rooms" : "room"} ${bill.room_numbers}`}
      />
      <PayForm
        action={takePayment}
        bill={id}
        leaving={leaving}
        guest={bill.guest_name}
        currency={bill.currency as Currency}
        balance={bill.balance_minor ?? 0}
        coming={bill.coming_minor ?? 0}
        rate={rate?.lrd_per_usd ?? null}
      />
    </>
  );
}
