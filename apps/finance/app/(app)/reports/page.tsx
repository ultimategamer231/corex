import { Filters } from "@/components/filters";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@/components/page-head";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { ReportView } from "@/components/report-view";
import { demoInstance } from "@/lib/demo";
import { loadAccounts } from "@/lib/finance";
import { todayIso } from "@corex/product/format";
import { getSettings } from "@/lib/org";
import {
  buildReport,
  readReportRequest,
  type ReportParams,
  reportQuery,
} from "@/lib/report-request";
import { REPORTS } from "@/lib/reports";
import { pageFrom } from "@/lib/pages";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Reports" };

type Props = { searchParams: Promise<ReportParams & { page?: string }> };

export default async function ReportsPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(MANAGER);
  const settings = await getSettings();
  const params = await searchParams;
  const request = readReportRequest(params, todayIso(settings.timezone));
  const [accounts, table] = await Promise.all([
    loadAccounts(supabase),
    buildReport(supabase, request, settings.baseCurrency),
  ]);
  const query = reportQuery(request).toString();
  return (
    <>
      <PageHeader
        title="Reports"
        description="Cash basis: money in and out when it was received or paid."
      />
      <Filters label="Choose a report">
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
        <div className="flex w-60 max-w-full flex-col gap-1.5">
          <Label htmlFor="account">Account (for statements)</Label>
          <Select id="account" name="account" defaultValue={request.account ?? ""}>
            <option value="">Choose an account</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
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
      </Filters>

      {!table ? (
        <p className="text-muted">Choose an account to see its statement.</p>
      ) : (
        <ReportView
          table={table}
          exportHref={`/reports/export?${query}`}
          demo={demoInstance() !== null}
          page={pageFrom(params.page)}
        />
      )}
    </>
  );
}
