import { ReportView } from "@corex/product/components/report-view";
import { Section } from "@corex/product/components/section";
import { todayIso } from "@corex/product/format";
import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { TabLinks } from "@corex/ui/components/tab-links";
import { DocumentFinder } from "@/components/document-finder";
import { classOptions } from "@/lib/classes";
import { schoolEnv } from "@/lib/env";
import { getSettings } from "@/lib/org";
import { currentTerm, termLabel } from "@/lib/queries";
import {
  buildReport,
  readReportRequest,
  type ReportRequest,
  REPORTS,
  reportQuery,
  reportsFor,
} from "@/lib/reports";
import { GRADES_OFFICE, hasAnyRole } from "@/lib/roles";
import type { SchoolDb } from "@/lib/supabase";

type Props = {
  db: SchoolDb;
  roles: readonly string[];
  params: Record<string, string | undefined>;
};

/** The High School's reports: a tab per report, for the classes or for one class. */
export async function HighSchoolReports({ db, roles, params }: Props) {
  const { timezone } = await getSettings();
  const documents = hasAnyRole(roles, GRADES_OFFICE);
  const printing = documents && params.report === "documents";
  const today = todayIso(timezone);
  const report = printing ? null : await readReportRequest(db, roles, params, today);
  const tabs = reportsFor(roles).map((kind) => ({
    href: `/reports?report=${kind}`,
    label: REPORTS[kind].label as string,
    active: report?.kind === kind,
  }));
  if (documents) {
    tabs.push({ href: "/reports?report=documents", label: "To print", active: printing });
  }
  return (
    <>
      <PageHeader
        title="Reports"
        description="Look at a report on screen, or download it as a PDF or for Excel."
      />
      <TabLinks label="Reports" tabs={tabs} className="mb-6" />
      {report ? (
        <>
          <Filters report={report} today={today} />
          <ReportView
            table={await buildReport(db, report)}
            exportHref={`/reports/export?${reportQuery(report)}`}
            demo={schoolEnv().demo}
            empty={EMPTY[report.kind]}
            shorter={REPORTS[report.kind].byClass ? "Choose a class." : undefined}
          />
        </>
      ) : null}
      {printing ? (
        <div className="flex flex-col gap-10">
          <DocumentFinder db={db} q={params.q} college={false} />
          <ClassIdCards db={db} />
        </div>
      ) : null}
    </>
  );
}

const EMPTY: Record<ReportRequest["kind"], string> = {
  students: "No students yet.",
  attendance: "No attendance in these days.",
  grades: "No published grades in this semester yet.",
  balances: "Nobody owes anything here.",
  received: "No payments in these days.",
};

function Filters({ report, today }: { report: ReportRequest; today: string }) {
  const { byClass, dates, terms } = REPORTS[report.kind];
  return (
    <form
      // A new tab starts with its own filters.
      key={report.kind}
      className="mb-6 flex flex-wrap items-end gap-3"
      aria-label="Choose what to show"
    >
      <input type="hidden" name="report" value={report.kind} />
      {byClass ? (
        <div className="flex w-52 max-w-full flex-col gap-1.5">
          <Label htmlFor="class">Class</Label>
          <Select id="class" name="class" defaultValue={report.section?.id ?? ""}>
            <option value="">All classes</option>
            {report.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
      {terms ? (
        <div className="flex w-60 max-w-full flex-col gap-1.5">
          <Label htmlFor="term">Semester</Label>
          <Select id="term" name="term" defaultValue={report.term?.id}>
            {report.terms.map((t) => (
              <option key={t.id} value={t.id}>
                {termLabel(t)}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
      {dates ? (
        <>
          <div className="flex w-40 flex-col gap-1.5">
            <Label htmlFor="from">From</Label>
            <Input
              id="from"
              name="from"
              type="date"
              defaultValue={report.period.from}
              max={today}
            />
          </div>
          <div className="flex w-40 flex-col gap-1.5">
            <Label htmlFor="to">To</Label>
            <Input id="to" name="to" type="date" defaultValue={report.period.to} max={today} />
          </div>
        </>
      ) : null}
      <Button type="submit" variant="secondary">
        Show
      </Button>
    </form>
  );
}

async function ClassIdCards({ db }: { db: SchoolDb }) {
  const term = await currentTerm(db);
  const classes = term ? await classOptions(db, term.academic_year_id) : [];
  const full = classes.filter((c) => c.students > 0);
  if (full.length === 0) return null;
  return (
    <Section
      title="ID cards for a class"
      id="id-cards"
      description="Five cards to a page, front and back side by side, to cut out and fold."
    >
      <form
        action="/reports/id-cards"
        className="flex flex-wrap items-end gap-3"
        aria-label="ID cards"
      >
        <div className="flex w-60 max-w-full flex-col gap-1.5">
          <Label htmlFor="card-class">Class</Label>
          <Select id="card-class" name="class">
            {full.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label} ({c.students})
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="secondary">
          Open ID cards
        </Button>
      </form>
    </Section>
  );
}
