import { renderAgainstAdvicePdf } from "@corex/pdf";
import { pdfResponse } from "@corex/product/pdf";
import { getSettings, letterhead } from "@/lib/org";
import { paperStay } from "../paper";

/** The form a patient signs who leaves although the doctor advises to stay. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { stay, patient, ward, doctors } = await paperStay((await params).id);
  const [{ timezone }, org] = await Promise.all([getSettings(), letterhead()]);
  const pdf = await renderAgainstAdvicePdf({
    org,
    timezone,
    patient,
    ward,
    doctor: doctors.get(stay.doctor_id) ?? "Doctor",
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `AGAINST-ADVICE-${stay.patients.patient_number}.pdf`);
}
