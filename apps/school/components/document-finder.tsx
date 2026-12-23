import { Section } from "@corex/product/components/section";
import { personName } from "@corex/product/format";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { currentTerm, rows, termLabel } from "@/lib/queries";
import type { SchoolDb } from "@/lib/supabase";

/** Finds a student to print the transcript (College) or the report card (High School). */
export async function DocumentFinder({
  db,
  q: raw,
  college,
}: {
  db: SchoolDb;
  q?: string;
  college: boolean;
}) {
  const term = college ? null : await currentTerm(db);
  const q = (raw ?? "")
    .replace(/[,()*%\\]/g, " ")
    .trim()
    .slice(0, 80);
  const students = q
    ? rows(
        await db
          .from("students")
          .select("id, student_number, first_name, middle_name, last_name")
          .or(`first_name.ilike.*${q}*,last_name.ilike.*${q}*,student_number.ilike.*${q}*`)
          .order("last_name")
          .limit(25),
      )
    : [];
  return (
    <Section
      title={college ? "Transcripts and grade reports" : "Report cards"}
      id="transcripts"
      description={
        college
          ? "Find a student to print their transcript."
          : `Find a student to print the report card${term ? ` of ${termLabel(term)}` : ""}.`
      }
    >
      <form className="flex flex-wrap items-end gap-3" role="search" aria-label="Find a student">
        {college ? null : <input type="hidden" name="report" value="documents" />}
        <div className="flex min-w-60 flex-1 flex-col gap-1.5">
          <Label htmlFor="q">Name or student number</Label>
          <Input id="q" name="q" type="search" defaultValue={q} />
        </div>
        <Button type="submit" variant="secondary">
          Find
        </Button>
      </form>
      {q && students.length === 0 ? <p className="text-muted">No students match.</p> : null}
      {students.length > 0 ? (
        <TableScroll label="Students found">
          <Table>
            <thead>
              <tr>
                <Th>Student</Th>
                <Th>
                  <span className="sr-only">Documents</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.id}>
                  <Td>
                    <span className="font-semibold">{personName(s)}</span>
                    <p className="text-sm text-muted">{s.student_number}</p>
                  </Td>
                  <Td className="text-right">
                    {college ? (
                      <a
                        className={buttonVariants({ variant: "secondary", size: "sm" })}
                        href={`/reports/transcript/${s.id}`}
                      >
                        Transcript<span className="sr-only"> for {personName(s)}</span>
                      </a>
                    ) : term ? (
                      <a
                        className={buttonVariants({ variant: "secondary", size: "sm" })}
                        href={`/reports/report-card/${s.id}/${term.id}`}
                      >
                        Report card<span className="sr-only"> for {personName(s)}</span>
                      </a>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      ) : null}
    </Section>
  );
}
