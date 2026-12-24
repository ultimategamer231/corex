import { ReportView } from "@corex/product/components/report-view";
import { todayIso } from "@corex/product/format";
import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { demoInstance } from "@/lib/demo";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import {
  buildReport,
  readReportRequest,
  type ReportParams,
  REPORTS,
  reportQuery,
} from "@/lib/reports";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<ReportParams>;
}) {
  const { supabase } = await requireRoles(MANAGER);
  const settings = await getSettings();
  const { words } = readOptions(settings.config);
  const today = todayIso(settings.timezone);
  const request = readReportRequest(await searchParams, today);
  const table = await buildReport(request, {
    db: supabase,
    currency: settings.baseCurrency,
    words,
    today,
  });
  return (
    <>
      <PageHeader title="Reports" description="Read them here, or take them as PDF or Excel." />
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
        exportHref={`/reports/export?${reportQuery(request).toString()}`}
        demo={demoInstance() !== null}
      />
    </>
  );
}
