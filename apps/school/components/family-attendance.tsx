import type { CurrentMember } from "@corex/core/auth";
import { personName } from "@corex/product/format";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { CalendarCheck } from "lucide-react";
import { ChildSwitcher } from "@/components/child-switcher";
import { MarkTiles } from "@/components/register";
import { StatusBadge } from "@/components/status-badge";
import { attendanceRate, countMarks, total } from "@/lib/attendance";
import { familyChildren } from "@/lib/highschool";
import { longDay } from "@/lib/home";
import { currentTerm, rows, termLabel } from "@/lib/queries";
import type { SchoolDb } from "@/lib/supabase";

/** Students and parents: the semester's attendance, and every day away or late. */
export async function FamilyAttendance({
  db,
  member,
  chosen,
}: {
  db: SchoolDb;
  member: CurrentMember;
  chosen?: string;
}) {
  const term = await currentTerm(db);
  const children = await familyChildren(db, member, term?.academic_year_id);
  const child = children.find((c) => c.id === chosen) ?? children[0];
  if (!child || !term)
    return (
      <PageHeader
        title="Attendance"
        description="No student record is linked to this account yet."
      />
    );
  // One row a school day, so a semester stays far below the 1,000 rows of one read.
  const days = rows(
    await db
      .from("attendance")
      .select("id, date, status, note")
      .eq("student_id", child.id)
      .eq("class_ref_type", "section")
      .gte("date", term.starts_on)
      .lte("date", term.ends_on)
      .order("date", { ascending: false })
      .order("id"),
  );
  const counts = countMarks(days.map((d) => d.status));
  const rate = attendanceRate(counts);
  const missed = days.filter((d) => d.status !== "present");
  const notes = missed.some((d) => d.note);
  return (
    <>
      <PageHeader
        title="Attendance"
        description={`${personName(child)}${child.class ? `, ${child.class}` : ""}, ${termLabel(term)}`}
      />
      <ChildSwitcher items={children} current={child.id} path="/attendance" />
      {rate === null ? (
        <EmptyState
          icon={<CalendarCheck />}
          title="No days recorded yet"
          description="Attendance appears here once the class teacher records it."
        />
      ) : (
        <div className="flex flex-col gap-5">
          <p className="text-lg text-ink-soft">
            In school{" "}
            <strong className="text-ink">
              {counts.present + counts.late} of {total(counts)} days
            </strong>{" "}
            ({Math.round(rate)}%).
          </p>
          <MarkTiles counts={counts} />
          <section aria-labelledby="missed" className="flex flex-col gap-3">
            <h2 id="missed" className="text-lg font-bold">
              Days away or late
            </h2>
            {missed.length === 0 ? (
              <p className="text-muted">None this semester. Well done!</p>
            ) : (
              <TableScroll label="Days away or late">
                <Table>
                  <thead>
                    <tr>
                      <Th>Day</Th>
                      <Th>State</Th>
                      {notes ? <Th>Note</Th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {missed.map((d) => (
                      <tr key={d.id}>
                        <Td className="font-semibold">{longDay(d.date)}</Td>
                        <Td>
                          <StatusBadge status={d.status} />
                        </Td>
                        {notes ? <Td className="text-muted">{d.note}</Td> : null}
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableScroll>
            )}
          </section>
        </div>
      )}
    </>
  );
}
