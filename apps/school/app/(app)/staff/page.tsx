import { buttonVariants } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { Initials } from "@corex/ui/components/initials";
import { PageHeader } from "@corex/ui/components/page-header";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { classOptions } from "@/lib/classes";
import { requireEdition } from "@/lib/edition";
import { type Lesson, teachingText } from "@/lib/people";
import { currentTerm, rows, selectAll } from "@/lib/queries";
import { GRADES_OFFICE, roleLabel } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Staff" };

/** Who works here, and which classes they teach this year. */
export default async function StaffPage() {
  const { supabase, member } = await requireRoles(GRADES_OFFICE);
  requireEdition("highschool");
  const [people, term] = await Promise.all([
    supabase.rpc("staff_directory").then(rows),
    currentTerm(supabase),
  ]);
  const classes = term ? await classOptions(supabase, term.academic_year_id) : [];
  const taught = term
    ? await selectAll((from, to) =>
        supabase
          .from("section_subjects")
          .select("id, teacher_id, section_id, subjects(name), sections!inner(academic_year_id)")
          .eq("sections.academic_year_id", term.academic_year_id)
          .not("teacher_id", "is", null)
          .order("id")
          .range(from, to),
      )
    : [];
  const order = new Map(classes.map((c, i) => [c.id, { i, label: c.label }]));
  const perClass = new Map<string, number>();
  for (const t of taught) perClass.set(t.section_id, (perClass.get(t.section_id) ?? 0) + 1);
  const staff = people
    .map((p) => {
      const lessons: Lesson[] = taught
        .filter((t) => t.teacher_id === p.user_id)
        .map((t) => ({
          subject: t.subjects?.name ?? "",
          class: order.get(t.section_id)?.label ?? "",
          order: order.get(t.section_id)?.i ?? 0,
          all: perClass.get(t.section_id) ?? 0,
        }));
      return {
        id: p.user_id,
        name: p.display_name,
        role: roleLabel(p.roles, "highschool"),
        teacherOnly: p.roles.every((r) => r === "teacher"),
        homeroom: classes
          .filter((c) => c.teacherId === p.user_id)
          .map((c) => c.label)
          .join(", "),
        teaches: teachingText(lessons),
      };
    })
    .sort((a, b) => Number(a.teacherOnly) - Number(b.teacherOnly) || a.name.localeCompare(b.name));
  const teachers = staff.filter((s) => s.teacherOnly).length;
  return (
    <>
      <PageHeader
        title="Staff"
        description={`${staff.length} people, ${teachers} of them ${teachers === 1 ? "teacher" : "teachers"}`}
        actions={
          memberHas(member, ["super_admin"]) ? (
            <Link href="/settings" className={buttonVariants({ variant: "primary" })}>
              <UserPlus aria-hidden="true" />
              Add a staff member
            </Link>
          ) : null
        }
      />
      <CardList label="Staff">
        {staff.map((s) => (
          <CardListItem
            key={s.id}
            title={
              <span className="inline-flex min-h-11 items-center font-semibold">{s.name}</span>
            }
            badge={<span className="text-sm text-muted">{s.role}</span>}
          >
            {s.homeroom ? <span>Class teacher of {s.homeroom}</span> : null}
            {s.teaches ? <span className="basis-full">{s.teaches}</span> : null}
          </CardListItem>
        ))}
      </CardList>
      <TableScroll label="Staff" className="hidden md:block">
        <Table>
          <thead>
            <tr>
              <Th>Name</Th>
              <Th>Role</Th>
              <Th>Class teacher of</Th>
              <Th>Teaches</Th>
            </tr>
          </thead>
          <tbody>
            {staff.map((s) => (
              <tr key={s.id}>
                <Td>
                  <span className="flex items-center gap-3">
                    <Initials name={s.name} />
                    <span className="font-semibold whitespace-nowrap">{s.name}</span>
                  </span>
                </Td>
                <Td className="whitespace-nowrap">{s.role}</Td>
                <Td className="whitespace-nowrap">{s.homeroom || "-"}</Td>
                <Td>{s.teaches || "-"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>
    </>
  );
}
