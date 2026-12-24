import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReportView } from "@corex/product/components/report-view";
import { demoInstance } from "@/lib/demo";
import { todayIso } from "@corex/product/format";
import { getFeatures } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import {
  buildReport,
  readReportRequest,
  type ReportParams,
  reportQuery,
} from "@/lib/report-request";
import { REPORTS, reportsFor } from "@/lib/reports";
import { REPORTS as REPORT_ROLES } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Reports" };

type Props = { searchParams: Promise<ReportParams> };

export default async function ReportsPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(REPORT_ROLES);
  const [settings, { on }] = await Promise.all([getSettings(), getFeatures()]);
  const allowed = reportsFor(member.roles, on);
  const request = readReportRequest(await searchParams, todayIso(settings.timezone), allowed);
  if (!request) notFound();
  const now = "now" in REPORTS[request.kind];
  const table = await buildReport(supabase, request, settings.timezone);
  const query = reportQuery(request).toString();
  return (
    <>
      <PageHeader
        title="Reports"
        description="Choose a report and the days. Every report can be downloaded as PDF or Excel."
      />
      <form className="mb-6 flex flex-wrap items-end gap-3" aria-label="Choose a report">
        <div className="flex w-72 max-w-full flex-col gap-1.5">
          <Label htmlFor="report">Report</Label>
          <Select id="report" name="report" defaultValue={request.kind}>
            {allowed.map((value) => (
              <option key={value} value={value}>
                {REPORTS[value].label}
              </option>
            ))}
          </Select>
        </div>
        {now ? null : (
          <>
            <div className="flex w-44 flex-col gap-1.5">
              <Label htmlFor="from">From</Label>
              <Input id="from" name="from" type="date" defaultValue={request.period.from} />
            </div>
            <div className="flex w-44 flex-col gap-1.5">
              <Label htmlFor="to">To</Label>
              <Input id="to" name="to" type="date" defaultValue={request.period.to} />
            </div>
          </>
        )}
        <Button type="submit" variant="secondary">
          Show report
        </Button>
      </form>

      <ReportView
        table={table}
        exportHref={`/reports/export?${query}`}
        demo={demoInstance() !== null}
      />
    </>
  );
}
