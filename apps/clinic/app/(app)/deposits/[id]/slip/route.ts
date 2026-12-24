import { renderReceiptPdf } from "@corex/pdf";
import { personName } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { pdfResponse, toMoney } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { METHOD_IDS } from "@/lib/clinic";
import { depositNo } from "@/lib/deposits";
import { getSettings, letterhead } from "@/lib/org";
import { BILLING } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** The receipt for money paid when a patient gets a bed, before there is a bill. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(BILLING);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [deposit, settings] = await Promise.all([
    supabase
      .from("deposits")
      .select(
        "number, amount_minor, currency, method, reference, checked_at, returned_at, return_reason, patients(patient_number, first_name, middle_name, last_name)",
      )
      .eq("id", id)
      .eq("status", "confirmed")
      .not("admission_id", "is", null)
      .maybeSingle()
      .then(rows),
    getSettings(),
  ]);
  if (!deposit?.patients || !deposit.checked_at) notFound();
  const pdf = await renderReceiptPdf({
    org: await letterhead(),
    timezone: settings.timezone,
    number: deposit.number,
    invoiceNumber: null,
    purpose: "Stay in a ward. It comes off the bill.",
    receivedFrom: `${personName(deposit.patients)} (${deposit.patients.patient_number})`,
    amount: toMoney(deposit.amount_minor, deposit.currency),
    method: METHOD_IDS.find((m) => m === deposit.method) ?? "other",
    reference: deposit.reference,
    receivedAt: deposit.checked_at,
    balanceAfter: null,
    voidReason: deposit.returned_at ? `Money given back. ${deposit.return_reason ?? ""}` : null,
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `${depositNo(deposit.number)}.pdf`);
}
