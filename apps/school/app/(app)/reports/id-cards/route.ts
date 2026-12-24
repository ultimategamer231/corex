import { type IdCardPdfData, renderIdCardsPdf } from "@corex/pdf";
import { isUuid } from "@corex/product/ids";
import { pdfResponse } from "@corex/product/pdf";
import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { requireEdition } from "@/lib/edition";
import { letterhead } from "@/lib/org";
import { studentPhotos } from "@/lib/photo";
import { currentTerm, rows } from "@/lib/queries";
import { GRADES_OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** Student ID cards to print: ?student= for one, ?class= for a whole class. */
export async function GET(request: NextRequest) {
  requireEdition("highschool");
  const { supabase } = await requireRoles(GRADES_OFFICE);
  const student = request.nextUrl.searchParams.get("student");
  const section = request.nextUrl.searchParams.get("class");
  const id = student ?? section;
  const term = await currentTerm(supabase);
  if (!id || !isUuid(id) || !term) notFound();
  const placements = rows(
    await supabase
      .from("student_placements")
      .select(
        "sections!inner(name, grade_levels(name)), academic_years!inner(ends_on), students!inner(id, student_number, first_name, middle_name, last_name, status, emergency_name, emergency_relationship, emergency_phone, student_guardians(is_primary, guardians(first_name, last_name, relationship, phone)))",
      )
      .eq("academic_year_id", term.academic_year_id)
      .eq(student ? "student_id" : "section_id", id)
      .eq("students.status", "active"),
  );
  const first = placements[0];
  if (!first) notFound();
  const photos = await studentPhotos(
    supabase,
    placements.map((p) => p.students.id),
  );
  const cards: IdCardPdfData["cards"] = placements
    .map(({ students: s, sections }) => {
      const main = [...s.student_guardians].sort(
        (a, b) => Number(b.is_primary) - Number(a.is_primary),
      )[0]?.guardians;
      const contact = s.emergency_phone
        ? { name: s.emergency_name, relation: s.emergency_relationship, phone: s.emergency_phone }
        : main?.phone
          ? {
              name: `${main.first_name} ${main.last_name}`,
              relation: main.relationship,
              phone: main.phone,
            }
          : null;
      return {
        // A middle name does not fit on a card.
        name: `${s.first_name} ${s.last_name}`,
        className: `${sections.grade_levels?.name ?? ""} ${sections.name}`.trim(),
        studentNumber: s.student_number,
        photo: photos.get(s.id),
        emergency: contact && {
          name: [contact.name, contact.relation?.toLowerCase()].filter(Boolean).join(", ") || null,
          phone: contact.phone,
        },
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const pdf = await renderIdCardsPdf({
    org: await letterhead(),
    validUntil: new Intl.DateTimeFormat("en-GB", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${first.academic_years.ends_on}T00:00:00Z`)),
    cards,
  });
  const name = student ? (cards[0]?.studentNumber ?? "") : (cards[0]?.className ?? "");
  return pdfResponse(pdf, `ID-${name.replaceAll(" ", "-")}.pdf`);
}
