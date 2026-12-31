import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonVariants } from "@corex/ui/components/button";
import { Card, CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { ReportSheet } from "@/components/report-view";
import { State } from "@/components/state";
import { getBusiness, getShow } from "@/lib/business";
import { monthFrom, monthHref } from "@/lib/closing";
import { keptReport } from "@/lib/closing-report";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.closing;
export const metadata: Metadata = { title: W.reports };
type Props = { params: Promise<{ month: string; report: string }> };

/** What the books said when a month was closed, beside the time before (FIN-32, FIN-85). */
export default async function KeptPage({ params }: Props) {
  const { supabase } = await requireRoles(READERS);
  const [{ month: asked, report: id }, show] = await Promise.all([params, getShow()]);
  const month = monthFrom(asked);
  const report = month
    ? await keptReport(supabase, month, id, show, (await getBusiness()).kind)
    : null;
  if (!month || !report) notFound();
  const here = `${monthHref(month)}/kept/${id}`;
  return (
    <>
      <PageHeader
        title={report.sheet.title}
        back={{ href: monthHref(month), label: show.month(month) }}
        sign={<State look="quiet">{W.causes[report.cause]}</State>}
        actions={
          report.entry ? (
            <Link
              href={`/journal/${report.entry}`}
              className={buttonVariants({ variant: "secondary" })}
            >
              {words.closing.hand.inJournal}
            </Link>
          ) : null
        }
      />
      <div className="flex max-w-4xl flex-col gap-5">
        <ReportSheet
          sheet={report.sheet}
          heading={report.sheet.title}
          files={`${here}/export`}
          page={1}
          hrefFor={() => here}
        />
        {report.exceptions.length > 0 ? (
          <Card aria-labelledby="exceptions">
            <CardHead id="exceptions" title={W.exceptions} line />
            <ul className="divide-y divide-border">
              {report.exceptions.map((e) => (
                <li key={e.key} className="px-4 py-3 sm:px-6">
                  <p className="font-semibold">{`${e.title}: ${e.about}`}</p>
                  <p className="text-ink-soft">{e.reason ?? W.noReason}</p>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
