import { date, money, personName, todayIso } from "@corex/product/format";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Stat } from "@corex/ui/components/stat";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Textarea } from "@corex/ui/components/textarea";
import {
  ArrowLeft,
  CalendarCheck,
  FileText,
  GraduationCap,
  IdCard,
  Presentation,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  addGuardian,
  createParentLogin,
  createStudentLogin,
  placeStudent,
  removePhoto,
  savePapers,
  updateStudentRecord,
} from "@/app/(app)/students/actions";
import { ActivityList } from "@corex/product/components/activity-list";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { type GuardianDetails, GuardianBoxes, GuardianEdit } from "@/components/guardian-edit";
import { InvoiceTable } from "@/components/invoice-table";
import { MessageParent } from "@/components/message-parent";
import { PhotoForm } from "@/components/photo-form";
import { StatusBadge } from "@/components/status-badge";
import { TermGrades } from "@/components/term-grades";
import { loadActivity } from "@/lib/activity";
import { PAPER_KEYS, PAPERS, sexAndAge } from "@/lib/admission";
import { formatScore } from "@/lib/averages";
import { classOptions } from "@/lib/classes";
import { schoolEnv } from "@/lib/env";
import { loadTermReport } from "@/lib/highschool";
import { greeting, hourIn, longDay } from "@/lib/home";
import { getSettings } from "@/lib/org";
import { owesText } from "@/lib/people";
import { currentTerm, listTerms, rows, selectAll } from "@/lib/queries";
import { GRADES_OFFICE, MONEY, OFFICE, REGISTRAR, type Role } from "@/lib/roles";
import { memberHas, type Session } from "@/lib/session";
import type { Database, SchoolDb } from "@/lib/supabase";
import { parentMessages, whatsappNumber } from "@/lib/whatsapp";

type StudentRow = Database["school"]["Tables"]["students"]["Row"];

const TABS: { key: string; label: string; roles: readonly Role[] }[] = [
  { key: "overview", label: "Overview", roles: OFFICE },
  { key: "guardians", label: "Guardians", roles: OFFICE },
  { key: "academics", label: "Academics", roles: GRADES_OFFICE },
  { key: "attendance", label: "Attendance", roles: GRADES_OFFICE },
  { key: "fees", label: "Fees", roles: MONEY },
  { key: "documents", label: "Documents", roles: GRADES_OFFICE },
  { key: "details", label: "Details", roles: OFFICE },
  { key: "activity", label: "Activity", roles: ["super_admin"] },
];

type Props = Session & {
  id: string;
  params: { tab?: string; admitted?: string; page?: string };
};

const facts = "flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2 first:pt-0 last:pb-0";

/** One High School student: the key facts, then tabs that load only what they show. */
export async function HighSchoolStudent({ supabase, member, id, params }: Props) {
  const [student, term, settings] = await Promise.all([
    supabase.from("students").select("*").eq("id", id).maybeSingle().then(rows),
    currentTerm(supabase),
    getSettings(),
  ]);
  if (!student) notFound();
  const has = (roles: readonly Role[]) => memberHas(member, roles);
  const seesGrades = has(GRADES_OFFICE);
  const seesMoney = has(MONEY);
  const today = todayIso(settings.timezone);
  const tabs = TABS.filter((t) => has(t.roles));
  const tab = tabs.find((t) => t.key === params.tab)?.key ?? "overview";

  const [directory, placement, links, report, waiting] = await Promise.all([
    supabase
      .from("student_directory")
      .select("class, attendance_rate, balances")
      .eq("id", id)
      .single()
      .then(rows),
    term
      ? supabase
          .from("student_placements")
          .select("section_id, sections(homeroom_teacher_id)")
          .eq("student_id", id)
          .eq("academic_year_id", term.academic_year_id)
          .maybeSingle()
          .then(rows)
      : null,
    supabase
      .from("student_guardians")
      .select(
        "is_primary, guardians(id, first_name, last_name, relationship, phone, whatsapp, email, user_id)",
      )
      .eq("student_id", id)
      .then(rows),
    seesGrades && term ? loadTermReport(supabase, id, term.id) : null,
    seesMoney
      ? supabase
          .from("payment_checks")
          .select("amount_minor, currency, invoices!inner(party_id)")
          .eq("status", "waiting")
          .eq("invoices.party_id", id)
          .then(rows)
      : [],
  ]);
  const teachers = placement?.sections?.homeroom_teacher_id
    ? rows(await supabase.rpc("members_with_role", { p_role: "teacher" }))
    : [];
  const teacher = teachers.find((t) => t.user_id === placement?.sections?.homeroom_teacher_id);

  const guardians = links
    .flatMap((l) => (l.guardians ? [{ ...l.guardians, main: l.is_primary }] : []))
    .sort((a, b) => Number(b.main) - Number(a.main) || a.last_name.localeCompare(b.last_name));
  const owes = owesText(directory.balances);
  const checking = owesText(
    Object.fromEntries(
      [...new Set(waiting.map((w) => w.currency))].map((c) => [
        c,
        waiting.filter((w) => w.currency === c).reduce((sum, w) => sum + w.amount_minor, 0),
      ]),
    ),
  );
  const shown = report?.periods.filter((p) => report.subjects.some((s) => s.scores.has(p.id)));
  const { demo } = schoolEnv();
  const message = (g: (typeof guardians)[number], label?: string, variant?: "secondary") => {
    const number = whatsappNumber(g.whatsapp ?? g.phone);
    const relation = g.relationship?.toLowerCase();
    return number ? (
      <MessageParent
        name={`${g.first_name} ${g.last_name}`}
        detail={`${student.first_name}'s ${relation ?? "guardian"}, ${g.whatsapp ?? g.phone ?? ""}`}
        number={number}
        demo={demo}
        label={label}
        variant={variant}
        messages={parentMessages({
          greeting: greeting(hourIn(settings.timezone)),
          guardian: `${g.first_name} ${g.last_name}`,
          school: settings.orgName,
          student: student.first_name,
          owes,
          absent: seesGrades,
          results: (shown?.length ?? 0) > 0,
        })}
      />
    ) : null;
  };
  const main = guardians[0];

  return (
    <>
      <Link
        href="/students"
        className="-mt-2 mb-1 inline-flex min-h-11 items-center gap-2 text-[15px] font-semibold text-primary hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        All students
      </Link>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          {student.photo_file_id ? (
            // eslint-disable-next-line @next/next/no-img-element -- private, never optimized or kept
            <img
              src={`/students/${id}/photo?v=${student.photo_file_id}`}
              alt={`${student.first_name} ${student.last_name}`}
              className="h-20 w-16 shrink-0 rounded-2xl bg-tint object-cover md:h-25 md:w-20"
            />
          ) : (
            <Initials name={`${student.first_name} ${student.last_name}`} size="lg" />
          )}
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-2xl font-bold tracking-tight text-ink md:text-[28px]">
              {personName(student)}
            </h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-muted">
              <span>{directory.class ?? "No class this year"}</span>
              <span>{student.student_number}</span>
              <span>{sexAndAge(student.sex, student.date_of_birth, today)}</span>
              <StatusBadge status={student.status} />
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {seesGrades && term ? (
            <a
              className={buttonVariants({ variant: "secondary" })}
              href={`/reports/report-card/${id}/${term.id}`}
            >
              <FileText aria-hidden="true" />
              Report card
            </a>
          ) : null}
          {seesGrades && placement ? (
            <a
              className={buttonVariants({ variant: "secondary" })}
              href={`/reports/id-cards?student=${id}`}
            >
              <IdCard aria-hidden="true" />
              ID card
            </a>
          ) : null}
          {main ? message(main) : null}
        </div>
      </div>
      {params.admitted ? (
        <Alert tone="success" className="mb-5">
          Student admitted with number {student.student_number}.
          {has(REGISTRAR) ? (
            <>
              {" "}
              <Link href={`/students/${id}?tab=details`} className="font-semibold underline">
                Add a photo
              </Link>
            </>
          ) : null}
        </Alert>
      ) : null}

      <div className="mb-5 grid grid-cols-2 gap-3 md:gap-4 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none">
        {seesGrades ? (
          <>
            <Stat
              icon={<GraduationCap />}
              label="Average so far"
              value={report?.overall == null ? "-" : report.overall.toFixed(1)}
              detail={
                shown && shown.length > 0
                  ? `${shown.map((p) => p.name).join(", ")}. Pass mark ${report?.passMark ?? ""}`
                  : "No published grades yet"
              }
            />
            <Stat
              icon={<CalendarCheck />}
              label="Attendance"
              value={
                directory.attendance_rate === null
                  ? "-"
                  : `${Math.round(directory.attendance_rate)}%`
              }
              detail="This school year"
            />
          </>
        ) : null}
        {seesMoney ? (
          <Stat
            icon={<Wallet />}
            label="Balance"
            value={owes ? owesText(directory.balances, ", ") : "Paid up"}
            detail={checking ? `${checking} is being checked` : owes ? "Left to pay" : undefined}
          />
        ) : null}
        <Stat
          icon={<Presentation />}
          label="Class teacher"
          value={teacher?.display_name ?? "-"}
          detail={directory.class ?? undefined}
          className={seesGrades && seesMoney ? undefined : "max-xl:col-span-2"}
        />
      </div>

      <TabLinks
        label={personName(student)}
        className="mb-5"
        tabs={tabs.map((t) => ({
          href: t.key === "overview" ? `/students/${id}` : `/students/${id}?tab=${t.key}`,
          label: t.label,
          active: t.key === tab,
        }))}
      />

      {tab === "overview" ? (
        <div className="grid items-start gap-4 md:gap-5 lg:grid-cols-[1.6fr_1fr]">
          <div className="flex min-w-0 flex-col gap-4 md:gap-5">
            {report ? (
              <Panel id="grades" title={`Grades, ${report.term.name}`}>
                {shown && shown.length > 0 ? (
                  <TermGrades report={{ ...report, periods: shown }} />
                ) : (
                  <p className="text-muted">Grades appear here once they are approved.</p>
                )}
              </Panel>
            ) : null}
            {seesMoney ? <FeesPanel db={supabase} studentId={id} /> : null}
          </div>
          <div className="flex min-w-0 flex-col gap-4 md:gap-5">
            <Panel
              id="guardians"
              title="Guardians"
              link={{ href: `/students/${id}?tab=guardians`, label: "See all" }}
            >
              {main ? (
                <div className="flex items-center gap-3">
                  <Initials name={`${main.first_name} ${main.last_name}`} />
                  <span className="flex flex-col">
                    <span className="font-semibold">
                      {main.first_name} {main.last_name}
                    </span>
                    <span className="text-sm text-muted">
                      {[main.relationship, "main contact"].filter(Boolean).join(", ")}
                    </span>
                  </span>
                </div>
              ) : (
                <p className="text-muted">No guardian recorded.</p>
              )}
              <dl className="divide-y divide-border-subtle text-[15px]">
                {(
                  [
                    ["Phone", main?.phone],
                    ["WhatsApp", main?.whatsapp],
                    [
                      "Emergency contact",
                      [student.emergency_name, student.emergency_relationship?.toLowerCase()]
                        .filter(Boolean)
                        .join(", "),
                    ],
                    ["Emergency phone", student.emergency_phone],
                  ] as const
                )
                  .filter(([, value]) => value)
                  .map(([label, value]) => (
                    <div key={label} className={facts}>
                      <dt className="text-muted">{label}</dt>
                      <dd className="font-semibold">{value}</dd>
                    </div>
                  ))}
              </dl>
            </Panel>
            {seesGrades ? (
              <PapersPanel db={supabase} studentId={id} tz={settings.timezone} />
            ) : null}
          </div>
        </div>
      ) : null}

      {tab === "guardians" ? (
        <Guardians
          db={supabase}
          student={student}
          guardians={guardians.map((g) => ({
            ...g,
            contact: message(g, `Message ${g.first_name}`, "secondary"),
          }))}
          edits={has(REGISTRAR)}
          // Creating sign-ins is turned off on the demo (SPEC.md 11.3).
          signIns={has(["super_admin"]) && !demo}
        />
      ) : null}

      {tab === "academics" && term ? (
        <Academics
          db={supabase}
          studentId={id}
          yearId={term.academic_year_id}
          sectionId={placement?.section_id ?? null}
          edits={has(REGISTRAR)}
        />
      ) : null}

      {tab === "attendance" ? <Attendance db={supabase} studentId={id} /> : null}

      {tab === "fees" ? (
        <Panel id="invoices" title="Invoices">
          {checking ? (
            <Alert tone="info">
              {checking} was sent by mobile money or bank transfer and is waiting for a check.
            </Alert>
          ) : null}
          <InvoiceTable
            db={supabase}
            studentId={id}
            page={Math.max(1, Number(params.page) || 1)}
            hrefFor={(p) => `/students/${id}?tab=fees&page=${p}`}
            empty={<p className="text-muted">No invoices yet.</p>}
          />
        </Panel>
      ) : null}

      {tab === "documents" ? (
        <Documents db={supabase} studentId={id} edits={has(REGISTRAR)} tz={settings.timezone} />
      ) : null}

      {tab === "activity" ? <Changes db={supabase} studentId={id} /> : null}

      {tab === "details" ? (
        <Details
          student={student}
          edits={has(REGISTRAR)}
          signIns={has(["super_admin"]) && !demo}
          demo={demo}
          tz={settings.timezone}
        />
      ) : null}
    </>
  );
}

/** The last changes to the student's record, grades, attendance and fees. */
async function Changes({ db, studentId }: { db: SchoolDb; studentId: string }) {
  const [{ entries, older }, { timezone }] = await Promise.all([
    loadActivity(db, { student: studentId }),
    getSettings(),
  ]);
  if (entries.length === 0) return <p className="text-muted">No changes recorded yet.</p>;
  return (
    <>
      <ActivityList entries={entries} timezone={timezone} />
      {older ? <p className="mt-4 text-muted">Only the last {entries.length} are shown.</p> : null}
    </>
  );
}

async function FeesPanel({ db, studentId }: { db: SchoolDb; studentId: string }) {
  const invoices = rows(
    await db
      .from("invoices")
      .select("id, currency")
      .eq("party_type", "student")
      .eq("party_id", studentId)
      .in("status", ["issued", "partially_paid", "paid"]),
  );
  const amounts =
    invoices.length > 0
      ? rows(
          await db
            .from("invoice_balances")
            .select("invoice_id, total_minor, paid_minor")
            .in(
              "invoice_id",
              invoices.map((i) => i.id),
            ),
        )
      : [];
  const currencies = [...new Set(invoices.map((i) => i.currency))].sort().reverse();
  return (
    <Panel
      id="fees"
      title="Fees"
      link={{ href: `/students/${studentId}?tab=fees`, label: "See invoices" }}
    >
      {currencies.length === 0 ? <p className="text-muted">No invoices yet.</p> : null}
      {currencies.map((currency) => {
        const own = new Set(invoices.filter((i) => i.currency === currency).map((i) => i.id));
        const sum = (key: "total_minor" | "paid_minor") =>
          amounts
            .filter((a) => a.invoice_id && own.has(a.invoice_id))
            .reduce((total, a) => total + (a[key] ?? 0), 0);
        const billed = sum("total_minor");
        const paid = sum("paid_minor");
        return (
          <div key={currency} className="flex flex-col gap-2">
            <p className="flex flex-wrap justify-between gap-x-4 text-[15px]">
              <span>
                <strong>{money(paid, currency)}</strong>{" "}
                <span className="text-muted">paid of {money(billed, currency)}</span>
              </span>
              <span className={billed > paid ? "font-semibold" : "text-muted"}>
                {billed > paid ? `${money(billed - paid, currency)} left` : "Paid up"}
              </span>
            </p>
            <div aria-hidden="true" className="h-2 rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${billed > 0 ? Math.min(100, (paid / billed) * 100) : 0}%` }}
              />
            </div>
          </div>
        );
      })}
    </Panel>
  );
}

const readPapers = async (db: SchoolDb, studentId: string) =>
  new Map(
    rows(
      await db.from("student_papers").select("paper, received_on").eq("student_id", studentId),
    ).map((p) => [p.paper, p.received_on]),
  );

async function PapersPanel({ db, studentId, tz }: { db: SchoolDb; studentId: string; tz: string }) {
  const papers = await readPapers(db, studentId);
  return (
    <Panel
      id="papers"
      title="Documents"
      link={{ href: `/students/${studentId}?tab=documents`, label: "Open" }}
    >
      <ul className="divide-y divide-border-subtle text-[15px]">
        {PAPER_KEYS.map((p) => (
          <li key={p} className={facts}>
            <span className={papers.has(p) ? "font-semibold" : "text-muted"}>{PAPERS[p]}</span>
            <span className="text-sm text-muted">
              {papers.has(p) ? date(papers.get(p), tz) : "Not received"}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

type GuardianCard = GuardianDetails & {
  main: boolean;
  user_id: string | null;
  contact: React.ReactNode;
};

async function Guardians({
  db,
  student,
  guardians,
  edits,
  signIns,
}: {
  db: SchoolDb;
  student: StudentRow;
  guardians: GuardianCard[];
  edits: boolean;
  signIns: boolean;
}) {
  // Brothers and sisters at the school: the same parent, another child.
  const siblings =
    guardians.length > 0
      ? rows(
          await db
            .from("student_guardians")
            .select("guardian_id, students(id, first_name, last_name)")
            .in(
              "guardian_id",
              guardians.map((g) => g.id),
            )
            .neq("student_id", student.id),
        )
      : [];
  return (
    <div className="grid items-start gap-4 md:gap-5 lg:grid-cols-2">
      {guardians.length === 0 ? (
        <Panel id="no-guardian" title="Guardians">
          <p className="text-muted">No guardian recorded.</p>
        </Panel>
      ) : null}
      {guardians.map((g) => {
        const others = siblings.flatMap((s) =>
          s.guardian_id === g.id && s.students ? [s.students] : [],
        );
        return (
          <Panel key={g.id} id={`guardian-${g.id}`} title={`${g.first_name} ${g.last_name}`}>
            <div className="flex flex-wrap gap-2">
              {g.main ? <Badge variant="brand">Main contact</Badge> : null}
              {g.user_id ? <Badge variant="info">Parent sign-in active</Badge> : null}
            </div>
            <dl className="divide-y divide-border-subtle text-[15px]">
              {(
                [
                  ["Relationship", g.relationship],
                  ["Phone", g.phone],
                  ["WhatsApp", g.whatsapp],
                  ["Email", g.email],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className={facts}>
                  <dt className="text-muted">{label}</dt>
                  <dd className="font-semibold wrap-anywhere">{value ?? "-"}</dd>
                </div>
              ))}
            </dl>
            {others.length > 0 ? (
              <p className="text-[15px]">
                <span className="text-muted">Also at the school: </span>
                {others.map((o, i) => (
                  <span key={o.id}>
                    {i > 0 ? ", " : ""}
                    <Link
                      href={`/students/${o.id}`}
                      className="font-semibold text-primary underline"
                    >
                      {o.first_name} {o.last_name}
                    </Link>
                  </span>
                ))}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {g.contact}
              {edits ? <GuardianEdit guardian={g} /> : null}
            </div>
            {signIns ? (
              // Stays mounted after saving so the one-time password message remains visible.
              <ActionForm
                action={createParentLogin}
                resetOnSuccess={false}
                aria-label={`Parent sign-in for ${g.first_name}`}
              >
                {g.user_id ? null : (
                  <>
                    <input type="hidden" name="guardian_id" value={g.id} />
                    <FormField
                      name="email"
                      label="Parent email"
                      id={`parent-email-${g.id}`}
                      required
                    >
                      <Input type="email" defaultValue={g.email ?? ""} />
                    </FormField>
                    <div>
                      <SubmitButton variant="secondary" size="sm">
                        Create parent sign-in
                      </SubmitButton>
                    </div>
                  </>
                )}
              </ActionForm>
            ) : null}
          </Panel>
        );
      })}
      <Panel id="emergency" title="In an emergency, call">
        {student.emergency_name || student.emergency_phone ? (
          <p>
            <strong>{student.emergency_name}</strong>
            {student.emergency_relationship
              ? `, ${student.emergency_relationship.toLowerCase()}`
              : ""}
            <br />
            {student.emergency_phone}
          </p>
        ) : (
          <p className="text-muted">Nobody recorded. Add one under Details.</p>
        )}
      </Panel>
      {edits ? (
        <Panel id="add-guardian" title="Add a guardian">
          <ActionForm action={addGuardian} aria-label="Add a guardian">
            <input type="hidden" name="student_id" value={student.id} />
            <GuardianBoxes />
            <div>
              <SubmitButton variant="secondary">Add guardian</SubmitButton>
            </div>
          </ActionForm>
        </Panel>
      ) : null}
    </div>
  );
}

async function Academics({
  db,
  studentId,
  yearId,
  sectionId,
  edits,
}: {
  db: SchoolDb;
  studentId: string;
  yearId: string;
  sectionId: string | null;
  edits: boolean;
}) {
  const [terms, placements, classes] = await Promise.all([
    listTerms(db),
    db
      .from("student_placements")
      .select("id, sections(name, grade_levels(name)), academic_years(name, starts_on)")
      .eq("student_id", studentId)
      .then(rows),
    edits ? classOptions(db, yearId) : [],
  ]);
  const reports = (
    await Promise.all(
      terms
        .filter((t) => t.academic_year_id === yearId)
        .map((t) => loadTermReport(db, studentId, t.id)),
    )
  ).filter((r) => r !== null);
  placements.sort((a, b) =>
    (b.academic_years?.starts_on ?? "").localeCompare(a.academic_years?.starts_on ?? ""),
  );
  return (
    <div className="grid items-start gap-4 md:gap-5 lg:grid-cols-[1.6fr_1fr]">
      <div className="flex min-w-0 flex-col gap-4 md:gap-5">
        {reports.map((r) => {
          const shown = r.periods.filter((p) => r.subjects.some((s) => s.scores.has(p.id)));
          return (
            <Panel
              key={r.term.id}
              id={`term-${r.term.id}`}
              title={r.term.label}
              caption={r.overall === null ? undefined : `Average ${formatScore(r.overall)}`}
            >
              {shown.length > 0 ? (
                <>
                  <TermGrades report={r} />
                  <div>
                    <a
                      className={buttonVariants({ variant: "secondary", size: "sm" })}
                      href={`/reports/report-card/${studentId}/${r.term.id}`}
                    >
                      <FileText aria-hidden="true" />
                      Report card<span className="sr-only"> for {r.term.label}</span>
                    </a>
                  </div>
                </>
              ) : (
                <p className="text-muted">Grades appear here once they are approved.</p>
              )}
            </Panel>
          );
        })}
      </div>
      <Panel id="classes" title="Classes">
        {placements.length === 0 ? (
          <p className="text-muted">Not placed in a class.</p>
        ) : (
          <dl className="divide-y divide-border-subtle text-[15px]">
            {placements.map((p) => (
              <div key={p.id} className={facts}>
                <dt className="text-muted">{p.academic_years?.name}</dt>
                <dd className="font-semibold">
                  {p.sections?.grade_levels?.name} {p.sections?.name}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {edits && classes.length > 0 ? (
          <ActionForm action={placeStudent} resetOnSuccess={false} aria-label="Class placement">
            <input type="hidden" name="student_id" value={studentId} />
            <FormField
              name="section_id"
              label={sectionId ? "Move to another class this year" : "Place in a class this year"}
              required
            >
              <Select defaultValue={sectionId ?? ""}>
                <option value="">Choose a class</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <div>
              <SubmitButton variant="secondary">Save class</SubmitButton>
            </div>
          </ActionForm>
        ) : null}
      </Panel>
    </div>
  );
}

async function Attendance({ db, studentId }: { db: SchoolDb; studentId: string }) {
  const year = await db
    .from("academic_years")
    .select("name, starts_on, ends_on")
    .order("is_current", { ascending: false })
    .order("starts_on", { ascending: false })
    .limit(1)
    .maybeSingle()
    .then(rows);
  const days = year
    ? await selectAll((from, to) =>
        db
          .from("attendance")
          .select("id, date, status, note")
          .eq("student_id", studentId)
          .gte("date", year.starts_on)
          .lte("date", year.ends_on)
          .order("date", { ascending: false })
          .order("id")
          .range(from, to),
      )
    : [];
  const count = (status: string) => days.filter((d) => d.status === status).length;
  const missed = days.filter((d) => d.status !== "present");
  return (
    <Panel id="attendance" title={`Attendance${year ? `, ${year.name}` : ""}`}>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ["Present", "present"],
            ["Late", "late"],
            ["Absent", "absent"],
            ["Excused", "excused"],
          ] as const
        ).map(([label, status]) => (
          <div key={status} className="rounded-lg bg-surface px-4 py-3">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="font-display text-xl font-bold tabular-nums">{count(status)}</dd>
          </div>
        ))}
      </dl>
      {missed.length === 0 ? (
        <p className="text-muted">
          {days.length > 0 ? "Present every day so far." : "Nothing recorded yet."}
        </p>
      ) : (
        <ul aria-label="Days not present" className="divide-y divide-border-subtle">
          {missed.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <span>
                {longDay(d.date)}
                {d.note ? <span className="text-muted"> {d.note}</span> : null}
              </span>
              <StatusBadge status={d.status} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

async function Documents({
  db,
  studentId,
  edits,
  tz,
}: {
  db: SchoolDb;
  studentId: string;
  edits: boolean;
  tz: string;
}) {
  const papers = await readPapers(db, studentId);
  if (!edits) return <PapersPanel db={db} studentId={studentId} tz={tz} />;
  return (
    <Panel
      id="papers"
      title="Papers received"
      caption="Tick what the family has handed in."
      className="max-w-2xl"
    >
      <ActionForm action={savePapers} resetOnSuccess={false} aria-label="Papers received">
        <input type="hidden" name="student_id" value={studentId} />
        <div className="divide-y divide-border-subtle">
          {PAPER_KEYS.map((p) => (
            <label key={p} className="flex min-h-12 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                name="papers"
                value={p}
                defaultChecked={papers.has(p)}
                className="size-5 accent-primary"
              />
              <span className="flex-1">{PAPERS[p]}</span>
              <span className="text-sm text-muted">
                {papers.has(p) ? date(papers.get(p), tz) : ""}
              </span>
            </label>
          ))}
        </div>
        <div>
          <SubmitButton>Save papers</SubmitButton>
        </div>
      </ActionForm>
    </Panel>
  );
}

function Details({
  student,
  edits,
  signIns,
  demo,
  tz,
}: {
  student: StudentRow;
  edits: boolean;
  signIns: boolean;
  demo: boolean;
  tz: string;
}) {
  if (!edits)
    return (
      <Panel id="details" title="Details" className="max-w-3xl">
        <dl className="divide-y divide-border-subtle text-[15px]">
          {(
            [
              ["Date of birth", student.date_of_birth ? date(student.date_of_birth, tz) : null],
              ["Nationality", student.nationality],
              ["Address", student.address],
              ["Phone", student.phone],
              ["Email", student.email],
              ["Last school", student.previous_school],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className={facts}>
              <dt className="text-muted">{label}</dt>
              <dd className="font-semibold wrap-anywhere">{value ?? "-"}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    );
  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <Panel id="photo" title="Photo" className="max-w-3xl">
        <PhotoForm
          studentId={student.id}
          name={`${student.first_name} ${student.last_name}`}
          demo={demo}
        />
        {student.photo_file_id ? (
          <div>
            <ConfirmAction
              action={removePhoto}
              fields={{ student_id: student.id }}
              triggerLabel="Remove photo"
              title="Remove this photo?"
              description="The profile and the ID card go back to showing no photo."
              confirmLabel="Remove photo"
            />
          </div>
        ) : null}
      </Panel>
      <Panel id="details" title="Details" className="max-w-3xl">
        <ActionForm
          action={updateStudentRecord}
          resetOnSuccess={false}
          aria-label="Student details"
        >
          <input type="hidden" name="id" value={student.id} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="first_name" label="First name" required>
              <Input defaultValue={student.first_name} />
            </FormField>
            <FormField name="middle_name" label="Middle name">
              <Input defaultValue={student.middle_name ?? ""} />
            </FormField>
            <FormField name="last_name" label="Last name" required>
              <Input defaultValue={student.last_name} />
            </FormField>
            <FormField name="sex" label="Girl or boy">
              <Select defaultValue={student.sex ?? ""}>
                <option value="">Not given</option>
                <option value="female">Girl</option>
                <option value="male">Boy</option>
              </Select>
            </FormField>
            <FormField name="date_of_birth" label="Date of birth">
              <Input type="date" defaultValue={student.date_of_birth ?? ""} />
            </FormField>
            <FormField name="status" label="Status" required>
              <Select defaultValue={student.status}>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="withdrawn">Withdrawn</option>
                <option value="graduated">Graduated</option>
              </Select>
            </FormField>
            <FormField name="nationality" label="Nationality">
              <Input defaultValue={student.nationality ?? ""} />
            </FormField>
            <FormField name="phone" label="Student's phone">
              <Input type="tel" defaultValue={student.phone ?? ""} />
            </FormField>
            <FormField name="email" label="Student's email">
              <Input type="email" defaultValue={student.email ?? ""} />
            </FormField>
            <FormField name="previous_school" label="Last school">
              <Input defaultValue={student.previous_school ?? ""} />
            </FormField>
            <FormField name="previous_grade" label="Last grade finished">
              <Input defaultValue={student.previous_grade ?? ""} />
            </FormField>
            <FormField name="address" label="Address" className="sm:col-span-2">
              <Textarea rows={2} defaultValue={student.address ?? ""} />
            </FormField>
            <FormField name="emergency_name" label="Emergency contact">
              <Input defaultValue={student.emergency_name ?? ""} />
            </FormField>
            <FormField name="emergency_relationship" label="Who is this?">
              <Input defaultValue={student.emergency_relationship ?? ""} />
            </FormField>
            <FormField name="emergency_phone" label="Emergency phone">
              <Input type="tel" defaultValue={student.emergency_phone ?? ""} />
            </FormField>
          </div>
          <div>
            <SubmitButton>Save details</SubmitButton>
          </div>
        </ActionForm>
      </Panel>
      {signIns ? (
        <Panel
          id="portal"
          title="Student sign-in"
          caption="The student can see their published grades, attendance, fees and announcements."
          className="max-w-3xl"
        >
          {/* Stays mounted after saving so the one-time password message remains visible. */}
          <ActionForm
            action={createStudentLogin}
            resetOnSuccess={false}
            aria-label="Create portal sign-in"
            className="max-w-md"
          >
            {student.user_id ? (
              <p className="font-medium">
                The sign-in is active{student.email ? ` for ${student.email}` : ""}.
              </p>
            ) : (
              <>
                <input type="hidden" name="student_id" value={student.id} />
                <FormField name="email" label="Student email" required>
                  <Input type="email" defaultValue={student.email ?? ""} />
                </FormField>
                <div>
                  <SubmitButton>Create sign-in</SubmitButton>
                </div>
              </>
            )}
          </ActionForm>
        </Panel>
      ) : null}
    </div>
  );
}
