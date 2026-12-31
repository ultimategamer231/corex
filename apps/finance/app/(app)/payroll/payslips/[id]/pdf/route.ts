import { renderBusinessPaper } from "@corex/pdf/business-paper";
import { isUuid } from "@corex/product/ids";
import { pdfResponse } from "@corex/product/pdf";
import { words } from "@/words";
import { notFound } from "next/navigation";
import { getBusiness, getShow } from "@/lib/business";
import { noteExport } from "@/lib/exports";
import { loadSeller } from "@/lib/documents";
import { PAPER_FONTS } from "@/lib/paper-fonts";
import { rateText, type RunRates } from "@/lib/pay-rules";
import { loadSlip, slipPaper, workedText, type YearNote } from "@/lib/payroll";
import { requirePayroll } from "@/lib/payroll-access";

const W = words.payroll;

/** A payslip from the lines saved with the run (FIN-06); drafts are not printed. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requirePayroll({ single: true });
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const found = await loadSlip(supabase, id);
  if (!found || found.slip.payroll_runs.status === "draft") notFound();
  const { slip, lines } = found;
  const { payroll_runs: run, employees: employee } = slip;
  const [seller, show, business] = await Promise.all([
    loadSeller(supabase),
    getShow(),
    getBusiness(),
  ]);
  const { currency } = slip;
  const name = `${employee.first_name} ${employee.last_name}`;
  const paper = slipPaper(
    {
      currency,
      net: Number(slip.net_minor),
      month: run.period_month,
      paid: run.status === "paid",
      worked: workedText(slip, show),
      rates: Object.entries(slip.rates as RunRates).map(([c, r]) =>
        rateText(c, business.main_currency, r, show),
      ),
      employee: {
        name,
        number: employee.employee_number,
        taxNumber: employee.tax_number,
        socialNumber: employee.social_number,
        position: employee.position,
        method: employee.payment_method,
        reference: employee.bank_or_wallet_ref,
      },
      lines: lines.map((l) => ({
        name: l.name,
        kind: l.kind,
        amount: Number(l.amount_minor),
        note:
          l.table_currency && l.table_currency !== currency
            ? W.inTable(
                show.money(
                  Number(l.table_pay_minor) + Number(l.table_extra_minor ?? 0),
                  l.table_currency,
                ),
                show.money(l.table_tax_minor, l.table_currency),
              )
            : null,
      })),
      year: ((slip.year_note ?? []) as YearNote[]).map((n) =>
        W.paper.year(
          n.rule,
          show.money(n.pay, n.currency),
          show.money(n.due, n.currency),
          show.money(n.kept, n.currency),
        ),
      ),
    },
    seller,
    show,
  );
  await noteExport(supabase, W.slipOf(name), "pdf", [run.period_month]);
  return pdfResponse(
    await renderBusinessPaper(paper, PAPER_FONTS),
    `payslip-${employee.employee_number}-${run.period_month.slice(0, 7)}.pdf`,
  );
}
