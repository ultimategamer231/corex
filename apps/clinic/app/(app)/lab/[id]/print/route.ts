import { renderLabResultPdf } from "@corex/pdf";
import { date, personName, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { pdfResponse } from "@corex/product/pdf";
import { notFound } from "next/navigation";
import { ageText, SEX } from "@/lib/clinic";
import { FLAG_TEXT, labList, loadResults, normalText } from "@/lib/lab";
import { getSettings, letterhead } from "@/lib/org";
import { LAB_VIEW } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** The result on the center's paper, for the patient or another hospital. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(LAB_VIEW);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [test] = await labList(supabase, { p_request_id: id });
  const last = test ? (await loadResults(supabase, [id])).get(id)?.[0] : undefined;
  if (!test || !last) notFound();
  const logged = await supabase.rpc("log_view", {
    p_table_name: "lab_results",
    p_record_id: last.id,
  });
  if (logged.error) throw new Error(logged.error.message);
  const [{ timezone }, org] = await Promise.all([getSettings(), letterhead()]);
  const pdf = await renderLabResultPdf({
    org,
    timezone,
    test: test.test_name,
    patient: {
      name: personName(test),
      detail: [
        test.patient_number,
        test.sex ? SEX[test.sex as keyof typeof SEX].toLowerCase() : null,
        ageText(test.date_of_birth, todayIso(timezone)),
        test.date_of_birth ? `born ${date(test.date_of_birth, timezone)}` : null,
      ]
        .filter(Boolean)
        .join(", "),
    },
    doctor: test.doctor_name ?? "Doctor",
    askedAt: test.asked_at,
    sampleAt: test.sample_at,
    sentAt: last.sent_at,
    sentBy: last.sent_by_name ?? "Lab",
    rows: last.findings.map((f) => ({
      name: f.name,
      value: f.unit ? `${f.value} ${f.unit}` : f.value,
      normal: normalText(f)?.replace(/^Normal /, "") ?? "",
      flag: f.flag && f.flag !== "normal" ? FLAG_TEXT[f.flag] : null,
    })),
    note: last.note,
    correction:
      last.version > 1 ? { version: last.version, reason: last.correction_reason ?? "" } : null,
    generatedAt: new Date(),
  });
  return pdfResponse(pdf, `LAB-${test.patient_number}.pdf`);
}
