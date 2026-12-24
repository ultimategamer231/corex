import { renderReferralPdf } from "@corex/pdf";
import { notFound } from "next/navigation";
import { date, personName, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { pdfResponse } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import { ageText, loadClinicians, SEX } from "@/lib/clinic";
import { getSettings, letterhead } from "@/lib/org";
import { CLINICIAN } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** A doctor's letter to another department or hospital, to print and sign. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; referral: string }> },
) {
  const { supabase } = await requireRoles(CLINICIAN);
  const { id, referral } = await params;
  if (!isUuid(id) || !isUuid(referral)) notFound();
  const letter = await supabase
    .from("referrals")
    .select(
      "id, from_doctor, to_place, letter, created_at, patients(id, patient_number, first_name, middle_name, last_name, sex, date_of_birth, has_allergies, allergy_notes)",
    )
    .eq("id", referral)
    .eq("encounter_id", id)
    .maybeSingle()
    .then(rows);
  const p = letter?.patients;
  if (!letter?.to_place || !p) notFound();
  const logged = await supabase.rpc("log_view", {
    p_table_name: "referrals",
    p_record_id: referral,
  });
  if (logged.error) throw new Error(logged.error.message);
  const [{ timezone }, doctors, org] = await Promise.all([
    getSettings(),
    loadClinicians(supabase),
    letterhead(),
  ]);
  const pdf = await renderReferralPdf({
    org,
    timezone,
    writtenAt: letter.created_at,
    to: letter.to_place,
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
      allergies: p.has_allergies ? p.allergy_notes : null,
    },
    letter: letter.letter,
    doctor: doctors.find((d) => d.id === letter.from_doctor)?.name ?? "Doctor",
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `REFERRAL-${p.patient_number}.pdf`);
}
