import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { pageHref } from "@/lib/read-page";
import { OLD_NAMES, REPORT_GROUPS } from "@/lib/report-request";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.reports;
export const metadata: Metadata = { title: W.title };

type Props = { searchParams: Promise<Record<string, string | undefined>> };

/** All reports by what somebody wants to know. */
export default async function ReportsPage({ searchParams }: Props) {
  await requireRoles(MANAGER);
  // Links from before each report had its own page.
  const { report, ...choices } = await searchParams;
  const now = report ? OLD_NAMES[report] : undefined;
  if (now) redirect(pageHref(`/reports/${now}`, choices)(1));
  return (
    <>
      <PageHeader title={W.title} description={W.about} />
      <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-2">
        {(Object.keys(REPORT_GROUPS) as (keyof typeof REPORT_GROUPS)[]).map((group) => (
          <Card key={group} aria-labelledby={`reports-${group}`}>
            <CardHead id={`reports-${group}`} title={W.groups[group]} line />
            <ul className="divide-y divide-border">
              {REPORT_GROUPS[group].map((kind) => (
                <li key={kind}>
                  <Link
                    href={`/reports/${kind}`}
                    className="flex min-h-[62px] flex-col justify-center px-4 py-2.5 transition-colors duration-100 hover:bg-surface sm:px-6"
                  >
                    <span className="font-semibold text-primary">{W.names[kind]}</span>
                    <span className="text-[15px] text-muted">{W.hints[kind]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}
