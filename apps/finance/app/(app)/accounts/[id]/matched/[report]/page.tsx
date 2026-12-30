import { Alert } from "@corex/ui/components/alert";
import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { takeBackReport } from "@/app/(app)/accounts/bank-actions";
import { ConfirmAction } from "@/components/action-form";
import { PageHeader } from "@/components/page-head";
import { ReportSheet } from "@/components/report-view";
import { State } from "@/components/state";
import { requireAccount } from "@/lib/bank/data";
import { matchingReport } from "@/lib/bank/reports";
import { READERS } from "@/lib/roles";
import { getShow } from "@/lib/business";
import { words } from "@/words";

const W = words.bank;
export const metadata: Metadata = { title: W.tabs.reports };
type Props = {
  params: Promise<{ id: string; report: string }>;
  searchParams: Promise<{ done?: string }>;
};

/** A finished matching, as it was when it was finished (FIN-28). */
export default async function MatchedPage({ params, searchParams }: Props) {
  const [{ id, report: reportId }, { done }, show] = await Promise.all([
    params,
    searchParams,
    getShow(),
  ]);
  const { supabase } = await requireAccount(id, "bank", READERS);
  const [report, last] = await Promise.all([
    matchingReport(supabase, id, reportId, show),
    supabase.rpc("matched_up_to", { p_account_id: id }).then(rows) as Promise<string | null>,
  ]);
  if (!report) notFound();
  const here = `/accounts/${id}/matched/${reportId}`;
  return (
    <>
      <PageHeader
        title={report.sheet.title}
        back={{ href: `/accounts/${id}/match?show=reports`, label: W.titleShort }}
        sign={report.takenBack ? <State look="quiet">{W.takenBack}</State> : null}
        actions={
          !report.takenBack && last === report.day ? (
            <ConfirmAction
              action={takeBackReport}
              fields={{ id: reportId }}
              triggerLabel={W.takeBack}
              title={W.takeBackAsk(show.day(report.day))}
              description={W.takeBackAbout}
              reasonLabel={W.reason}
              confirmLabel={W.takeBack}
            />
          ) : null
        }
      />
      <div className="flex max-w-4xl flex-col gap-5">
        {done === "finished" && !report.takenBack ? (
          <Alert tone="success">{W.finished}</Alert>
        ) : null}
        <ReportSheet
          sheet={report.sheet}
          heading={report.sheet.title}
          files={`${here}/export`}
          page={1}
          hrefFor={() => here}
        />
      </div>
    </>
  );
}
