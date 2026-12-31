import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { CreditForm } from "@/components/selling/credit-form";
import { billName, loadBill } from "@/lib/buying";
import { loadFormBasics } from "@/lib/money-forms";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { goodsLeft } from "@/lib/stock";
import { words } from "@/words";

const W = words.buying;
export const metadata: Metadata = { title: W.credit };

export default async function CreditBillPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(MANAGER);
  const { id } = await params;
  const bill = isUuid(id) ? await loadBill(supabase, id) : null;
  if (!bill) notFound();
  if (bill.status === "draft" || bill.status === "void" || bill.starting_id)
    redirect(`/bills/${id}`);
  const [notes, basics] = await Promise.all([
    supabase
      .from("supplier_notes")
      .select("supplier_note_lines(bill_line_id, amount_minor, tax_minor)")
      .eq("bill_id", id)
      .eq("status", "issued")
      .then(rows),
    loadFormBasics(),
  ]);
  const gone = notes.flatMap((n) => n.supplier_note_lines);
  const goods = await goodsLeft(
    supabase,
    bill.lines.map((l) => ({ id: l.id, from: l.delivery_line_id })),
  );
  const lines = bill.lines
    .map((l) => {
      const before = gone.filter((g) => g.bill_line_id === l.id);
      const net = before.reduce((sum, g) => sum + g.amount_minor, 0);
      const tax = before.reduce((sum, g) => sum + g.tax_minor, 0);
      // As the bill shows it. A line that is only tax shows its tax (credit_bill).
      const inside = bill.tax_included || l.amount_minor === 0;
      const shown = l.amount_minor + (inside ? l.tax_minor : 0);
      return {
        id: l.id,
        description: l.description,
        quantity: String(Number(l.quantity)),
        shown,
        left: shown - net - (inside ? tax : 0),
        tax: l.tax_minor,
        taxLeft: l.tax_minor - tax,
        // A supplier credits amounts, so nobody knows how many came back before.
        back: before.length > 0 ? null : "0",
        included: inside,
        goods: goods.get(l.id),
      };
    })
    .filter((l) => l.left > 0);
  const name = bill.number ? W.bill(bill.number) : `${bill.supplier}, ${billName(null)}`;
  return (
    <>
      <PageHeader
        title={W.crediting.title(name)}
        description={W.crediting.about}
        back={{ href: `/bills/${id}`, label: name }}
      />
      {lines.length === 0 ? (
        <Card className="p-6">{W.crediting.nothing}</Card>
      ) : (
        <CreditForm
          side="supplier"
          id={crypto.randomUUID()}
          invoice={id}
          lines={lines}
          included={bill.tax_included}
          currency={bill.currency}
          open={bill.open}
          country={basics.country}
          today={basics.today}
        />
      )}
    </>
  );
}
