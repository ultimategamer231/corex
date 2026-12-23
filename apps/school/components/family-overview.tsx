import type { CurrentMember } from "@corex/core/auth";
import { money, percent, personName } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import { Stat } from "@corex/ui/components/stat";
import Link from "next/link";
import { formatScore } from "@/lib/averages";
import { familyStudents, loadTermReport } from "@/lib/highschool";
import { currentTerm, rows } from "@/lib/queries";
import type { SchoolDb } from "@/lib/supabase";

/** Students and parents: results, attendance and balance of each of their own. */
export async function FamilyOverview({ db, member }: { db: SchoolDb; member: CurrentMember }) {
  const [children, term] = await Promise.all([familyStudents(db, member), currentTerm(db)]);
  if (children.length === 0)
    return (
      <p className="text-muted">No student record is linked to this account yet. Ask the school.</p>
    );
  const summaries = await Promise.all(
    children.map(async (c) => ({
      child: c,
      report: term ? await loadTermReport(db, c.id, term.id) : null,
      balances: await db
        .from("student_balances")
        .select("currency, balance_minor")
        .eq("student_id", c.id)
        .then(rows),
    })),
  );
  return (
    <>
      {summaries.map(({ child, report, balances }) => {
        const days = report
          ? report.attendance.present +
            report.attendance.absent +
            report.attendance.late +
            report.attendance.excused
          : 0;
        return (
          <section
            key={child.id}
            aria-labelledby={`child-${child.id}`}
            className="flex flex-col gap-3"
          >
            <h2 id={`child-${child.id}`} className="text-xl font-bold">
              {personName(child)}{" "}
              <span className="text-base font-normal text-muted">
                {report?.gradeSection ?? child.student_number}
              </span>
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat
                label={`Average, ${term?.name ?? "this term"}`}
                value={formatScore(report?.overall ?? null)}
                detail={report ? `Pass mark ${report.passMark}` : undefined}
              />
              <Stat
                label="Attendance this term"
                value={percent(
                  (report?.attendance.present ?? 0) + (report?.attendance.late ?? 0),
                  days,
                )}
                detail={`${days} days recorded`}
              />
              {balances.length === 0 ? (
                <Stat label="Fee balance" value="Nothing due" />
              ) : (
                balances.map((b) => (
                  <Stat
                    key={b.currency}
                    label={`Fee balance (${b.currency})`}
                    value={money(b.balance_minor ?? 0, b.currency ?? "USD")}
                  />
                ))
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                className={buttonVariants({ variant: "secondary" })}
                href={`/grades?student=${child.id}`}
              >
                Grades<span className="sr-only"> for {personName(child)}</span>
              </Link>
            </div>
          </section>
        );
      })}
    </>
  );
}
