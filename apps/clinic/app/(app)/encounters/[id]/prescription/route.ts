import { renderPrescriptionPdf } from "@corex/pdf";
import { date, personName, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { pdfResponse } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { ageText, loadClinicians, SEX } from "@/lib/clinic";
import { getSettings, letterhead } from "@/lib/org";
import { MEDICINE_COLUMNS, medicineUse } from "@/lib/prescriptions";
import { CLINICIAN } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** The medicines of a visit on the center's paper, for any pharmacy. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(CLINICIAN);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // After a stay in the ward: only what the patient takes home.
  const home = new URL(request.url).searchParams.get("home") === "1";
  const [visit, medicines] = await Promise.all([
    supabase
      .from("encounters")
      .select(
        "id, patients(patient_number, first_name, middle_name, last_name, sex, date_of_birth, has_allergies, allergy_notes)",
      )
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    supabase
      .from("prescription_items")
      .select(MEDICINE_COLUMNS)
      .eq("encounter_id", id)
      .eq("for_home", home)
      .is("stopped_at", null)
      .order("created_at")
      .order("id")
      .then(rows),
  ]);
  const p = visit?.patients;
  const last = medicines.at(-1);
  if (!p || !last) notFound();
  const logged = await supabase.rpc("log_view", {
    p_table_name: "encounters",
    p_record_id: id,
  });
  if (logged.error) throw new Error(logged.error.message);
  const [{ timezone }, doctors, org] = await Promise.all([
    getSettings(),
    loadClinicians(supabase),
    letterhead(),
  ]);
  const pdf = await renderPrescriptionPdf({
    org,
    timezone,
    writtenAt: last.created_at,
    patient: {
      name: personName(p),
      detail: [
        p.patient_number,
        p.sex ? SEX[p.sex as keyof typeof SEX].toLowerCase() : null,
        ageText(p.date_of_birth, todayIso(timezone)),
        p.date_of_birth ? `born ${date(p.date_of_birth, timezone)}` : null,
      ]
        .filter(Boolean)
        .join(", "),
      allergies: p.has_allergies ? (p.allergy_notes ?? "see the patient record") : null,
    },
    medicines: medicines.map((m) => ({ name: m.medicine, use: medicineUse(m), note: m.note })),
    doctor: doctors.find((d) => d.id === last.doctor_id)?.name ?? "Doctor",
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `RX-${p.patient_number}.pdf`);
}
