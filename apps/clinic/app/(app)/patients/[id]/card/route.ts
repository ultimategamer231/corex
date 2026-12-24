import { renderPatientCardPdf } from "@corex/pdf";
import { notFound } from "next/navigation";
import { personName } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { pdfResponse } from "@corex/product/pdf";
import { qrPath } from "@corex/product/qr";
import { rows } from "@corex/product/queries";
import { requireFeature } from "@/lib/feature-state";
import { letterhead } from "@/lib/org";
import { FRONT_DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** The patient's card to print. The code holds only the patient number (CLN-13). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(FRONT_DESK);
  await requireFeature("patient_cards");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const patient = await supabase
    .from("patients")
    .select("patient_number, first_name, middle_name, last_name, date_of_birth")
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!patient) notFound();
  const pdf = await renderPatientCardPdf({
    org: await letterhead(),
    name: personName(patient),
    number: patient.patient_number,
    dateOfBirth: patient.date_of_birth,
    qr: qrPath(patient.patient_number),
  });
  return pdfResponse(pdf, `CARD-${patient.patient_number}.pdf`);
}
