import { selectAll } from "@corex/product/queries";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { BillForm } from "@/components/projects/bill-form";
import { forInput } from "@/lib/amounts";
import { hoursAccess } from "@/lib/hours-access";
import { requirePartPage } from "@/lib/part-page";
import { loadProject } from "@/lib/projects";
import { loadSaleBasics } from "@/lib/sale-form";
import { words } from "@/words";

const W = words.projects.bill;
export const metadata: Metadata = { title: W.title };
type Props = { params: Promise<{ id: string }> };

/** Puts approved hours on the draft of an invoice (FIN-57). */
export default async function BillHoursPage({ params }: Props) {
  const { supabase, member, office } = await requirePartPage("hours");
  const project = await loadProject(supabase, (await params).id);
  if (!office) notFound();
  if (!project.contact_id) redirect(`/projects/${project.id}/edit`);
  const [access, open, { form }] = await Promise.all([
    hoursAccess(supabase, member.roles),
    selectAll((from, to) =>
      supabase
        .from("hours")
        .select("id, employee_id, worked_on, minutes, note")
        .eq("project_id", project.id)
        .eq("state", "approved")
        .eq("billable", true)
        .is("invoice_id", null)
        .order("worked_on")
        .order("id")
        .range(from, to),
    ),
    loadSaleBasics(supabase, { currency: project.plan?.hour_currency ?? undefined }),
  ]);
  const { plan } = project;
  const taxes = form.taxes.filter((t) => t.active).map(({ id, name }) => ({ id, name }));
  return (
    <>
      <PageHeader
        title={W.title}
        description={`${project.name}, ${project.counterparties?.name ?? ""}. ${W.about}`}
        back={{ href: `/projects/${project.id}`, label: project.name }}
      />
      {open.length === 0 ? (
        <p className="text-muted">{W.none}</p>
      ) : (
        <BillForm
          id={crypto.randomUUID()}
          project={{ id: project.id, name: project.name }}
          // A form takes up to a thousand entries; the rest goes on the next invoice.
          hours={open.slice(0, 1000).map((h) => ({
            id: h.id,
            day: h.worked_on,
            who: access.names.get(h.employee_id) ?? "",
            minutes: h.minutes,
            note: h.note ?? "",
          }))}
          price={
            plan?.hour_price_minor && plan.hour_currency
              ? forInput(plan.hour_price_minor, plan.hour_currency, form.country)
              : ""
          }
          currency={plan?.hour_currency ?? form.main}
          currencies={form.currencies}
          taxes={taxes}
          tax={taxes.length === 1 ? (taxes[0]?.id ?? "") : ""}
          categories={form.categories}
          country={form.country}
        />
      )}
    </>
  );
}
