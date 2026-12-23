import type { CurrentMember } from "@corex/core/auth";
import { date, money, todayIso } from "@corex/product/format";
import { Badge } from "@corex/ui/components/badge";
import { Panel } from "@corex/ui/components/dashboard";
import { Initials } from "@corex/ui/components/initials";
import { Check, Clock, X } from "lucide-react";
import Link from "next/link";
import { ChildSwitcher } from "@/components/child-switcher";
import { attendanceRate, MARK_LABEL, type Mark, total } from "@/lib/attendance";
import { type Child, familyChildren, loadTermReport, type TermReport } from "@/lib/highschool";
import { getSettings } from "@/lib/org";
import { familyChecks } from "@/lib/payments";
import { listTerms, rows, type TermRow } from "@/lib/queries";
import type { SchoolDb } from "@/lib/supabase";

const link =
  "mt-auto inline-flex min-h-11 items-center self-start font-semibold text-primary underline underline-offset-4 hover:text-primary-dark";

/** Students and parents: one child at a time, with fees, results and attendance. */
export async function FamilyOverview({
  db,
  member,
  term,
  chosen,
}: {
  db: SchoolDb;
  member: CurrentMember;
  term: TermRow | null;
  chosen?: string;
}) {
  const children = await familyChildren(db, member, term?.academic_year_id);
  const child = children.find((c) => c.id === chosen) ?? children[0];
  if (!child)
    return (
      <p className="text-muted">No student record is linked to this account yet. Ask the school.</p>
    );
  return (
    <div>
      <ChildSwitcher items={children} current={child.id} path="/" />
      <div className="grid gap-4 md:gap-5 lg:grid-cols-3">
        <Fees db={db} child={child} />
        <Results db={db} child={child} term={term} />
        <Attendance db={db} child={child} term={term} />
      </div>
    </div>
  );
}

function Bar({ value }: { value: number }) {
  return (
    <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-surface-muted">
      <span
        className="block h-full rounded-full bg-primary"
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </span>
  );
}

const big = "font-display text-3xl leading-tight font-bold text-ink md:text-4xl";

async function Fees({ db, child }: { db: SchoolDb; child: Child }) {
  const [settings, checks, invoices] = await Promise.all([
    getSettings(),
    familyChecks(db, [child.id]),
    db
      .from("invoices")
      .select("id, currency, status, due_date")
      .eq("party_type", "student")
      .eq("party_id", child.id)
      .in("status", ["issued", "partially_paid"])
      .order("due_date")
      .then(rows),
  ]);
  const balances =
    invoices.length === 0
      ? []
      : rows(
          await db
            .from("invoice_balances")
            .select("invoice_id, total_minor, paid_minor")
            .in(
              "invoice_id",
              invoices.map((i) => i.id),
            ),
        );
  const open = (["USD", "LRD"] as const).flatMap((currency) => {
    const own = invoices.filter((i) => i.currency === currency);
    const sum = (key: "total_minor" | "paid_minor") =>
      balances
        .filter((b) => own.some((i) => i.id === b.invoice_id))
        .reduce((n, b) => n + (b[key] ?? 0), 0);
    const [billed, paid] = [sum("total_minor"), sum("paid_minor")];
    return billed > paid ? [{ currency, billed, left: billed - paid }] : [];
  });
  const due = invoices.find((i) => i.due_date)?.due_date;
  const late = due !== undefined && due !== null && due < todayIso(settings.timezone);
  const waiting = checks.filter((c) => c.status === "waiting");
  return (
    <Panel id="fees" title="Fees">
      {open.length === 0 ? (
        <>
          <p className={big}>Paid up</p>
          <p className="text-ink-soft">Nothing left to pay</p>
        </>
      ) : (
        <>
          {open.map((o) => (
            <div key={o.currency} className="flex flex-col gap-2">
              <p className={big}>{money(o.left, o.currency)}</p>
              <Bar value={((o.billed - o.left) / o.billed) * 100} />
            </div>
          ))}
          <p className="text-ink-soft">
            left to pay
            {due ? (late ? `, was due ${date(due)}` : ` by ${date(due)}`) : ""}
          </p>
        </>
      )}
      {waiting.map((w) => (
        <Badge key={w.id} variant="warning" className="self-start">
          <Clock aria-hidden="true" className="size-3.5" />
          {money(w.amount_minor ?? 0, w.currency ?? "USD")} is being checked
        </Badge>
      ))}
      <Link href="/fees" className={link}>
        See invoices and receipts
      </Link>
    </Panel>
  );
}

/** The newest semester of the year that has published grades. */
async function latestReport(
  db: SchoolDb,
  studentId: string,
  term: TermRow | null,
): Promise<TermReport | null> {
  if (!term) return null;
  const terms = (await listTerms(db)).filter(
    (t) => t.academic_year_id === term.academic_year_id && t.starts_on <= term.starts_on,
  );
  for (const t of terms) {
    const report = await loadTermReport(db, studentId, t.id);
    if (report?.overall != null) return report;
  }
  return null;
}

async function Results({ db, child, term }: { db: SchoolDb; child: Child; term: TermRow | null }) {
  const report = await latestReport(db, child.id, term);
  if (!report)
    return (
      <Panel id="results" title="Latest results">
        <p className="text-muted">Grades appear here once the school publishes them.</p>
      </Panel>
    );
  const graded = report.periods.filter((p) => report.subjects.some((s) => s.scores.has(p.id)));
  const subjects = report.subjects.filter((s) => s.passed !== null);
  const below = subjects.filter((s) => s.passed === false).length;
  return (
    <Panel id="results" title="Latest results">
      <p className={big}>{report.overall?.toFixed(1)}</p>
      <Bar value={report.overall ?? 0} />
      <p className="text-ink-soft">
        average, {report.term.name}
        {graded.length < report.periods.length
          ? ` after ${graded.map((p) => p.name).join(", ")}`
          : ""}
      </p>
      {below === 0 ? (
        <Badge variant="brand" className="self-start">
          <Check aria-hidden="true" className="size-3.5" />
          Passing all {subjects.length} subjects
        </Badge>
      ) : (
        <Badge variant="danger" className="self-start">
          Below {report.passMark} in {below} {below === 1 ? "subject" : "subjects"}
        </Badge>
      )}
      <Link href={`/grades?student=${child.id}`} className={link}>
        See grades and report card
      </Link>
    </Panel>
  );
}

async function Attendance({
  db,
  child,
  term,
}: {
  db: SchoolDb;
  child: Child;
  term: TermRow | null;
}) {
  const { timezone } = await getSettings();
  const today = todayIso(timezone);
  const [report, now] = await Promise.all([
    term ? loadTermReport(db, child.id, term.id) : null,
    db
      .from("attendance")
      .select("status")
      .eq("student_id", child.id)
      .eq("class_ref_type", "section")
      .eq("date", today)
      .maybeSingle()
      .then(rows),
  ]);
  const counts = report?.attendance;
  const rate = counts ? attendanceRate(counts) : null;
  const mark = now?.status as Mark | undefined;
  const here = mark === "present" || mark === "late";
  return (
    <Panel id="attendance" title="Attendance">
      {counts && rate !== null ? (
        <>
          <p className={big}>{Math.round(rate)}%</p>
          <Bar value={rate} />
          <p className="text-ink-soft">
            {counts.present + counts.late} of {total(counts)} school days, {report?.term.name}
          </p>
        </>
      ) : (
        <p className="text-muted">No days recorded yet this semester.</p>
      )}
      {mark ? (
        <Badge variant={here ? "brand" : "danger"} className="self-start">
          {here ? (
            <Check aria-hidden="true" className="size-3.5" />
          ) : (
            <X aria-hidden="true" className="size-3.5" />
          )}
          {mark === "present" ? "In school today" : `${MARK_LABEL[mark]} today`}
        </Badge>
      ) : null}
      <Link href={`/attendance?student=${child.id}`} className={link}>
        See the days missed
      </Link>
    </Panel>
  );
}

/** Who to ask about the child; the name is on the class timetable too. */
export async function ClassTeacher({
  db,
  member,
  term,
  chosen,
}: {
  db: SchoolDb;
  member: CurrentMember;
  term: TermRow | null;
  chosen?: string;
}) {
  const [children, settings] = await Promise.all([
    familyChildren(db, member, term?.academic_year_id),
    getSettings(),
  ]);
  const child = children.find((c) => c.id === chosen) ?? children[0];
  if (!child?.sectionId) return null;
  const { data: name } = await db.rpc("class_teacher", { p_section: child.sectionId });
  if (!name) return null;
  return (
    <Panel
      id="class-teacher"
      title={
        children.length > 1 || !member.roles.includes("student")
          ? `${child.first_name}'s class teacher`
          : "Your class teacher"
      }
    >
      <div className="flex items-center gap-3">
        <Initials name={name} />
        <span className="flex flex-col">
          <span className="font-semibold text-ink">{name}</span>
          <span className="text-sm text-muted">{child.class}</span>
        </span>
      </div>
      {settings.phone ? (
        <p className="text-ink-soft">
          Questions about results or attendance? Call the school office on{" "}
          <a
            href={`tel:${settings.phone.replace(/[^\d+]/g, "")}`}
            className="font-semibold whitespace-nowrap text-primary underline underline-offset-4"
          >
            {settings.phone}
          </a>
          .
        </p>
      ) : null}
    </Panel>
  );
}
