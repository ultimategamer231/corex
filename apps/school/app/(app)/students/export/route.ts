import { personName, todayIso } from "@corex/product/format";
import { DEMO_EXPORT_ROWS } from "@corex/product/demo";
import { reportResponse } from "@corex/product/report-export";
import type { Cell } from "@corex/product/report-table";
import type { NextRequest } from "next/server";
import { requireEdition } from "@/lib/edition";
import { schoolEnv } from "@/lib/env";
import { getSettings, letterhead } from "@/lib/org";
import { findStudents, mainGuardian, owesText, studentFilters } from "@/lib/people";
import { selectAll } from "@/lib/queries";
import { GRADES_OFFICE, MONEY, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";

/** The student list as an Excel file, with the same filters and columns as the screen. */
export async function GET(request: NextRequest) {
  const { supabase, member } = await requireRoles(OFFICE);
  requireEdition("highschool");
  const seesMoney = memberHas(member, MONEY);
  const seesAttendance = memberHas(member, GRADES_OFFICE);
  const filters = studentFilters(Object.fromEntries(request.nextUrl.searchParams), seesMoney);
  const { demo } = schoolEnv();
  let total = 0;
  const students = await selectAll(async (from, to) => {
    const page = await findStudents(supabase, filters).range(
      from,
      demo ? DEMO_EXPORT_ROWS - 1 : to,
    );
    total = page.count ?? 0;
    return page;
  });
  const settings = await getSettings();
  return reportResponse({
    table: {
      slug: "students",
      title: "Students",
      subtitle:
        students.length < total
          ? `The first ${students.length} of ${total} students. A demo export is short.`
          : `${total} ${total === 1 ? "student" : "students"}`,
      columns: [
        { label: "Student number" },
        { label: "Name" },
        { label: "Class" },
        { label: "Sex" },
        { label: "Date of birth" },
        { label: "Guardian" },
        { label: "Relationship" },
        { label: "Phone" },
        ...(seesAttendance ? [{ label: "Attendance" }] : []),
        ...(seesMoney ? [{ label: "Balance" }] : []),
        { label: "Status" },
      ],
      rows: students.map((s): Cell[] => {
        const guardian = mainGuardian(s.guardian);
        return [
          s.student_number ?? "",
          personName({
            first_name: s.first_name ?? "",
            middle_name: s.middle_name,
            last_name: s.last_name ?? "",
          }),
          s.class ?? "",
          s.sex ?? "",
          s.date_of_birth ?? "",
          guardian?.name ?? "",
          guardian?.relationship ?? "",
          guardian?.phone ?? "",
          ...(seesAttendance
            ? [s.attendance_rate === null ? "" : `${Math.round(s.attendance_rate)}%`]
            : []),
          ...(seesMoney ? [owesText(s.balances, ", ") ?? "Paid up"] : []),
          s.status ?? "",
        ];
      }),
    },
    params: { format: "xlsx", from: todayIso(settings.timezone) },
    org: await letterhead(),
    timezone: settings.timezone,
    demo,
  });
}
