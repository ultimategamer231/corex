import { renderStaySummaryPdf } from "@corex/pdf";
import { date } from "@corex/product/format";
import { pdfResponse } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { getSettings, letterhead } from "@/lib/org";
import { MEDICINE_COLUMNS, medicineUse } from "@/lib/prescriptions";
import { loadSummaries } from "@/lib/ward-care";
import { paperStay } from "../paper";

/** The signed summary, for the patient. The nurse prints it too while the patient is here. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase, stay, patient, ward, doctors } = await paperStay((await params).id);
  const summary = (await loadSummaries(supabase, stay.id)).find((s) => s.signed_at);
  if (!summary?.signed_at || !stay.admitted_at) notFound();
  const logged = await supabase.rpc("log_view", {
    p_table_name: "stay_summaries",
    p_record_id: summary.id,
  });
  if (logged.error) throw new Error(logged.error.message);
  const [{ timezone }, org, medicines] = await Promise.all([
    getSettings(),
    letterhead(),
    supabase
      .from("prescription_items")
      .select(MEDICINE_COLUMNS)
      .eq("encounter_id", stay.encounter_id)
      .eq("for_home", true)
      .is("stopped_at", null)
      .order("created_at")
      .order("id")
      .then(rows),
  ]);
  const pdf = await renderStaySummaryPdf({
    org,
    timezone,
    patient,
    ward,
    cameAt: stay.admitted_at,
    leftAt: stay.left_at,
    whatItWas: summary.what_it_was ?? "",
    whatWasDone: summary.what_was_done ?? "",
    atHome: summary.at_home,
    medicines: medicines.map((m) => ({ name: m.medicine, use: medicineUse(m), note: m.note })),
    comeBack: summary.come_back_on
      ? [date(summary.come_back_on, "UTC"), doctors.get(summary.come_back_to ?? "")]
          .filter(Boolean)
          .join(", ")
      : null,
    doctor: doctors.get(summary.written_by) ?? "Doctor",
    signedAt: summary.signed_at,
    correction: summary.correction_reason,
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `SUMMARY-${stay.patients.patient_number}.pdf`);
}
