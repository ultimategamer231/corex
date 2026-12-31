import type { BusinessPaper } from "@corex/pdf/business-paper";
import { renderBusinessPaper } from "@corex/pdf/business-paper";
import { isUuid } from "@corex/product/ids";
import { pdfResponse } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { getShow } from "@/lib/business";
import { requireBillsReader } from "@/lib/buying";
import { loadSeller } from "@/lib/documents";
import { billName } from "@/lib/doc-state";
import { noteExport } from "@/lib/exports";
import { PAPER_FONTS } from "@/lib/paper-fonts";
import { words } from "@/words";

const W = words.kept;
const P = W.paper;

/** What was kept back from one payment, on paper for the supplier (FIN-99). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireBillsReader();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [lines, payment] = await Promise.all([
    supabase
      .from("supplier_taxes")
      .select(
        "id, name, authority, percent, kept_on, currency, on_minor, amount_minor, bills(number)",
      )
      .eq("payment_id", id)
      .eq("status", "posted")
      .order("created_at")
      .order("id")
      .limit(500)
      .then(rows),
    supabase
      .from("supplier_payments")
      .select("number, counterparties(name, address, tax_number)")
      .eq("id", id)
      .maybeSingle()
      .then(rows),
  ]);
  const [first] = lines;
  if (!first || !payment) notFound();
  const [seller, show] = await Promise.all([loadSeller(supabase), getShow()]);
  const { currency } = first;
  const { counterparties: supplier } = payment;
  const number = show.count(payment.number);
  const paper: BusinessPaper = {
    size: "A4",
    title: P.title,
    number,
    stamp: null,
    layout: seller.look.layout,
    color: seller.look.color,
    logo: seller.logo,
    seller: { name: seller.name, lines: seller.lines },
    buyer: {
      label: P.supplier,
      name: supplier.name,
      lines: [
        supplier.address ?? "",
        supplier.tax_number ? `${P.taxNumber}: ${supplier.tax_number}` : "",
      ].filter(Boolean),
    },
    facts: [
      [P.day, show.day(first.kept_on)],
      ...(first.authority ? [[W.office, first.authority] as [string, string]] : []),
    ],
    tables: [
      {
        columns: [
          { label: P.bill, width: 3 },
          { label: `${P.counted}, ${currency}`, numeric: true, width: 1.6 },
          { label: P.percent, numeric: true, width: 1 },
          { label: `${P.kept}, ${currency}`, numeric: true, width: 1.6 },
        ],
        rows: lines.map((l) => ({
          cells: [
            billName(l.bills.number),
            show.amount(l.on_minor, currency),
            `${show.figure(l.percent)}%`,
            show.amount(l.amount_minor, currency),
          ],
          note: l.name,
        })),
      },
    ],
    totals: [],
    box: {
      label: P.total,
      value: show.money(
        lines.reduce((s, l) => s + l.amount_minor, 0),
        currency,
      ),
    },
    pay: null,
    mark: null,
    words: [P.note(seller.name)],
    foot: `${seller.name}  ·  ${P.title} ${number}`,
    page: words.papers.page,
  };
  await noteExport(supabase, `${W.statement} ${number}`, "pdf", [first.kept_on]);
  return pdfResponse(await renderBusinessPaper(paper, PAPER_FONTS), `tax-kept-back-${number}.pdf`);
}
