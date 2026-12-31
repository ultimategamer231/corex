import Link from "next/link";
import { Card, CardHead } from "@/components/card";
import { REPORT_GROUPS, reportHint, type ReportKind, reportName } from "@/lib/report-request";
import { words } from "@/words";

const W = words.reports;

/** All reports by what somebody wants to know. */
export function ReportsList({ hide = [], kind: of }: { hide?: ReportKind[]; kind: string }) {
  return (
    <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-2">
      {(Object.keys(REPORT_GROUPS) as (keyof typeof REPORT_GROUPS)[]).map((group) => (
        <Card key={group} aria-labelledby={`reports-${group}`}>
          <CardHead id={`reports-${group}`} title={W.groups[group]} line />
          <ul className="divide-y divide-border">
            {REPORT_GROUPS[group]
              .filter((kind) => !hide.includes(kind))
              .map((kind) => (
                <li key={kind}>
                  <Link
                    href={`/reports/${kind}`}
                    className="flex min-h-[62px] flex-col justify-center px-4 py-2.5 transition-colors duration-100 hover:bg-surface sm:px-6"
                  >
                    <span className="font-semibold text-primary">{reportName(kind, of)}</span>
                    <span className="text-[15px] text-muted">{reportHint(kind, of)}</span>
                  </Link>
                </li>
              ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
