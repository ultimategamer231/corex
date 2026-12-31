import { isUuid } from "@corex/product/ids";
import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { withCurrency } from "@/components/money/options";
import { PageHeader } from "@/components/page-head";
import { RunForm } from "@/components/paying/run-form";
import { getShow } from "@/lib/business";
import { loadCategories } from "@/lib/finance";
import { offeredTaxes } from "@/lib/kept";
import { loadFormBasics } from "@/lib/money-forms";
import { loadPayable, loadRun, requirePaying } from "@/lib/paying";
import { words } from "@/words";

const W = words.paying;
export const metadata: Metadata = { title: W.change };

/** A new version of a run that waits. The approval of the old one does not count for it (FIN-47). */
export default async function ChangeRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, change } = await requirePaying();
  const { id } = await params;
  const run = change && isUuid(id) ? await loadRun(supabase, id) : null;
  if (!run) notFound();
  if (
    !["waiting", "returned", "approved"].includes(run.state) ||
    run.items.some((i) => i.state !== "open")
  )
    redirect(`/paying/${id}`);
  const [basics, show, payable, categories, taxes] = await Promise.all([
    loadFormBasics(),
    getShow(),
    loadPayable(supabase, { currency: run.currency, type: run.accounts.type }, run),
    loadCategories(supabase),
    offeredTaxes(supabase),
  ]);
  const costs = categories.filter(
    (c) => (c.type === "cost" && c.active) || c.id === run.category_id,
  );
  const lines = run.items.flatMap((i) => i.lines);
  return (
    <>
      <PageHeader
        title={W.change}
        description={`${W.name(show.count(run.number))}, ${withCurrency({ name: run.accounts.name, currency: run.currency })}`}
        back={{ href: `/paying/${id}`, label: W.name(show.count(run.number)) }}
      />
      {run.state === "approved" ? (
        <Alert tone="info" className="mb-5">
          {run.steps.some((s) => s.step === "file") ? `${W.fileOut} ` : ""}
          {W.againAbout}
        </Alert>
      ) : null}
      <RunForm
        id={id}
        revision={run.revision}
        account={{ id: run.account_id, currency: run.currency }}
        country={basics.country}
        day={run.pay_on}
        note={run.note ?? ""}
        costs={costs.map(({ id: c, name }) => ({ id: c, name }))}
        category={run.category_id ?? costs.find((c) => c.key === "salaries")?.id ?? ""}
        {...payable}
        taxes={taxes}
        keeps={lines.some((l) => l.kept_tax_id !== null)}
        chosen={Object.fromEntries(
          lines.flatMap((l) => (l.bill_id ? [[l.bill_id, l.amount_minor + l.kept_minor]] : [])),
        )}
        slips={lines.flatMap((l) => l.payslip_id ?? [])}
      />
    </>
  );
}
