import { renderTreatmentPlanPdf } from "@corex/pdf";
import { date, money, personName } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { pdfResponse } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { loadClinicians } from "@/lib/clinic";
import { getSettings, letterhead } from "@/lib/org";
import { type Plan, PLAN_COLUMNS, plainName, planTotal, sorted } from "@/lib/plans";
import { PATIENT_LIST } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

type Patient = {
  patient_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
};

const PAY_NOTE: Record<string, string> = {
  once: "All at once.",
  sessions: "Each session on its day, products at the start.",
  parts: "In parts:",
};

/** The offer on the center's paper, for the patient to take home and sign. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(PATIENT_LIST);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [found, parts] = await Promise.all([
    supabase
      .from("treatment_plans")
      .select(`${PLAN_COLUMNS}, patients(patient_number, first_name, middle_name, last_name)`)
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("plan_parts")
      .select("number, due_on, amount_minor")
      .eq("plan_id", id)
      .order("number")
      .then(rows),
  ]);
  if (!found) notFound();
  const plan = sorted(found as unknown as Plan & { patients: Patient });
  const [{ timezone }, doctors, org] = await Promise.all([
    getSettings(),
    loadClinicians(supabase),
    letterhead(),
  ]);
  const amount = (minor: number) => money(minor, plan.currency);
  const pdf = await renderTreatmentPlanPdf({
    org,
    timezone,
    offeredAt: plan.created_at,
    patient: { name: personName(plan.patients), detail: plan.patients.patient_number },
    doctor: doctors.find((d) => d.id === plan.doctor_id)?.name ?? "Doctor",
    rows: plan.plan_items.map((i) => ({
      name: plainName(i.description),
      note: i.note,
      quantity: i.quantity,
      unit: amount(Number(i.unit_price_minor)),
      total: amount(i.quantity * Number(i.unit_price_minor)),
    })),
    total: amount(planTotal(plan.plan_items)),
    payNote: plan.pay_how ? PAY_NOTE[plan.pay_how] : null,
    payments: parts.map((x) => ({
      when: `Payment ${x.number}, ${date(x.due_on, "UTC")}`,
      amount: amount(Number(x.amount_minor)),
    })),
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `PLAN-${plan.patients.patient_number}.pdf`);
}
