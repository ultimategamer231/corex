import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { ReportView } from "@corex/product/components/report-view";
import { demoInstance } from "@/lib/demo";
import { todayIso } from "@corex/product/format";
import { getSettings } from "@/lib/org";
import {
  buildReport,
  readReportRequest,
  type ReportParams,
  reportQuery,
} from "@/lib/report-request";
import { REPORTS } from "@/lib/reports";
import { REPORTS as REPORT_ROLES } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Reports" };

type Props = { searchParams: Promise<ReportParams> };

export default async function ReportsPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(REPORT_ROLES);
  const settings = await getSettings();
  const request = readReportRequest(await searchParams, todayIso(settings.timezone));
  const table = await buildReport(supabase, request, settings.timezone);
  const query = reportQuery(request).toString();
  return (
    <>
      <PageHeader
        title="Reports"
        description="Money received and given back, services billed and visits. Download any report as PDF or Excel."
      />
      <form className="mb-6 flex flex-wrap items-end gap-3" aria-label="Choose a report">
        <div className="flex w-72 max-w-full flex-col gap-1.5">
          <Label htmlFor="report">Report</Label>
          <Select id="report" name="report" defaultValue={request.kind}>
            {Object.entries(REPORTS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex w-44 flex-col gap-1.5">
          <Label htmlFor="from">From</Label>
          <Input id="from" name="from" type="date" defaultValue={request.period.from} />
        </div>
        <div className="flex w-44 flex-col gap-1.5">
          <Label htmlFor="to">To</Label>
          <Input id="to" name="to" type="date" defaultValue={request.period.to} />
        </div>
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
