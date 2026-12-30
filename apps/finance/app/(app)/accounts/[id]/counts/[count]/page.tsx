import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { ReportSheet } from "@/components/report-view";
import { requireAccount } from "@/lib/bank/data";
import { countReport } from "@/lib/bank/reports";
import { READERS } from "@/lib/roles";
import { getShow } from "@/lib/business";
import { words } from "@/words";

const W = words.bank;
export const metadata: Metadata = { title: W.counts };
type Props = {
  params: Promise<{ id: string; count: string }>;
  searchParams: Promise<{ done?: string }>;
};

/** One count of a cash box. It never changes; what came later is said under it (FIN-71). */
export default async function CountPage({ params, searchParams }: Props) {
  const [{ id, count }, { done }, show] = await Promise.all([params, searchParams, getShow()]);
  const { supabase, account } = await requireAccount(id, "cash", READERS);
  const report = await countReport(supabase, account, count, show);
  if (!report) notFound();
  const here = `/accounts/${id}/counts/${count}`;
  return (
    <>
      <PageHeader
        title={report.sheet.title}
        back={{ href: `/accounts/${id}`, label: account.name }}
      />
      <div className="flex max-w-3xl flex-col gap-5">
        {done === "counted" ? <Alert tone="success">{W.countSaved}</Alert> : null}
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
