import type { Currency } from "@corex/core/money";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Back } from "@/components/bits";
import { PayForm } from "@/components/pay-form";
import { must } from "@/lib/action";
import { getRate } from "@/lib/bill";
import { requireFeature } from "@/lib/feature-state";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { payCompany } from "../../actions";

export const metadata: Metadata = { title: "Take a payment" };

export default async function PayCompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(DESK);
  await requireFeature("companies");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  must(await supabase.rpc("catch_up"));
  const [company, rate] = await Promise.all([
    supabase
      .from("company_list")
      .select("name, owed_minor, running_minor, currency")
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    getRate(),
  ]);
  if (!company?.name) notFound();
  return (
    <>
      <Back href={`/companies/${id}`}>{company.name}</Back>
      <PageHeader
        title="Take a payment"
        description="One payment can be for several invoices. The oldest ones are paid first"
      />
      <PayForm
        action={payCompany}
        bill={id}
        guest={company.name}
        company
        currency={(company.currency ?? "USD") as Currency}
        balance={company.owed_minor ?? 0}
        coming={company.running_minor ?? 0}
        rate={rate?.lrd_per_usd ?? null}
      />
    </>
  );
}
