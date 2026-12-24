import { date, personName, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { notFound } from "next/navigation";
import { ageText, loadClinicians, SEX } from "@/lib/clinic";
import { getSettings } from "@/lib/org";
import { loadPatient } from "@/lib/patients";
import { CLINICAL } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { loadStay } from "@/lib/wards";

/** What the papers of a stay have in common. For doctors and nurses only. */
export async function paperStay(id: string) {
  const { supabase } = await requireRoles(CLINICAL);
  if (!isUuid(id)) notFound();
  const stay = await loadStay(supabase, id);
  const [p, clinicians, { timezone }] = await Promise.all([
    stay ? loadPatient(supabase, stay.patient_id) : null,
    loadClinicians(supabase),
    getSettings(),
  ]);
  if (!stay?.patients || !p) notFound();
  const last = stay.bed_stays.at(-1)?.beds;
  return {
    supabase,
    stay: { ...stay, patients: stay.patients },
    doctors: new Map(clinicians.map((c) => [c.id, c.name])),
    ward: last?.wards?.name ?? stay.wards?.name ?? "Ward",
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
  };
}
