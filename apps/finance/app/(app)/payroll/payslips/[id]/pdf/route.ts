import { renderBusinessPaper } from "@corex/pdf/business-paper";
import { isUuid } from "@corex/product/ids";
import { pdfResponse } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import { words } from "@/words";
import { notFound } from "next/navigation";
import { getShow } from "@/lib/business";
import { noteExport } from "@/lib/exports";
import { loadSeller } from "@/lib/documents";
import { PAPER_FONTS } from "@/lib/paper-fonts";
import { type Slip, slipPaper } from "@/lib/payroll";
import { requirePayroll } from "@/lib/payroll-access";

const W = words.payroll;
const ORDER = { base: 0, allowance: 1, deduction: 2 } as const;

/** A payslip from the lines saved with the run (FIN-06); drafts are not printed. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requirePayroll({ single: true });
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const slip = await supabase
    .from("payslips")
    .select(
      "currency, net_minor, payroll_runs(period_month, status), employees(first_name, last_name, employee_number, position, payment_method, bank_or_wallet_ref)",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!slip || slip.payroll_runs.status === "draft") notFound();
  const { payroll_runs: run, employees: employee } = slip;
  const [lines, seller, show] = await Promise.all([
    supabase
      .from("payslip_lines")
      .select("name, kind, amount_minor")
      .eq("payslip_id", id)
      .order("name")
      .order("id")
      .limit(1000)
      .then(rows),
    loadSeller(supabase),
    getShow(),
  ]);
  const paper = slipPaper(
    {
      currency: slip.currency,
      net: Number(slip.net_minor),
      month: run.period_month,
      paid: run.status === "paid",
      employee: {
        name: `${employee.first_name} ${employee.last_name}`,
        number: employee.employee_number,
        position: employee.position,
        method: employee.payment_method,
        reference: employee.bank_or_wallet_ref,
      },
      lines: lines
        .map((l) => ({
          name: l.name,
          kind: l.kind as Slip["lines"][number]["kind"],
          amount: Number(l.amount_minor),
        }))
        .sort((a, b) => ORDER[a.kind] - ORDER[b.kind]),
    },
    seller,
    show,
  );
  const month = run.period_month;
  await noteExport(supabase, W.slipOf(`${employee.first_name} ${employee.last_name}`), "pdf", [
    month,
  ]);
  return pdfResponse(
    await renderBusinessPaper(paper, PAPER_FONTS),
    `payslip-${employee.employee_number}-${run.period_month.slice(0, 7)}.pdf`,
  );
}
