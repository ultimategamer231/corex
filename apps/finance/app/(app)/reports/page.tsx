import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { ReportsList } from "@/components/reports-list";
import { partState } from "@/lib/parts";
import { pageHref } from "@/lib/read-page";
import { OLD_NAMES } from "@/lib/report-request";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.reports;
export const metadata: Metadata = { title: W.title };

type Props = { searchParams: Promise<Record<string, string | undefined>> };

/** All reports by what somebody wants to know. */
export default async function ReportsPage({ searchParams }: Props) {
  await requireRoles(READERS);
  // Links from before each report had its own page.
  const { report, ...choices } = await searchParams;
  const now = report ? OLD_NAMES[report] : undefined;
  if (now) redirect(pageHref(`/reports/${now}`, choices)(1));
  const [projects, branches, stock] = await Promise.all([
    partState("projects"),
    partState("branches"),
    partState("stock"),
  ]);
  const hide = [
    ...(projects === "off" ? ["projects" as const] : []),
    ...(branches === "off" ? ["branches" as const] : []),
    ...(stock === "off" ? ["stock" as const] : []),
  ];
  return (
    <>
      <PageHeader title={W.title} description={W.about} />
      <ReportsList hide={hide} />
    </>
  );
}
