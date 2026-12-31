import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import { PrintButton } from "@/components/grants/print-button";
import { ReportHead } from "@/components/grants/report-head";
import { Pages } from "@/components/pages";
import { CARD } from "@/components/card";
import { getShow } from "@/lib/business";
import { signedFiles } from "@/lib/files";
import { loadCategories } from "@/lib/finance";
import { grantReport } from "@/lib/grant-report";
import { allCosts, costNames } from "@/lib/grants";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";

const W = words.grants;
export const metadata: Metadata = { title: W.receiptPages };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string; to?: string; page?: string }>;
};

/** The files of some entries and bills, by the entry or bill they belong to. */
async function filesOf(db: FinanceDb, ids: string[]) {
  if (ids.length === 0) return [];
  const [money, bills] = await Promise.all([
    db.from("money_files").select("entry_id, file_id").in("entry_id", ids).then(rows),
    db.from("bill_files").select("bill_id, file_id").in("bill_id", ids).then(rows),
  ]);
  return [
    ...money.map((f) => ({ of: f.entry_id, file: f.file_id })),
    ...bills.map((f) => ({ of: f.bill_id, file: f.file_id })),
  ];
}

/** The photos of the receipts, each on a page of its own with the number of its entry (FIN-60). */
export default async function DonorReceiptsPage({ params, searchParams }: Props) {
  const query = await searchParams;
  const { supabase, grant, days } = await grantReport(params, query);
  const [costs, categories, show] = await Promise.all([
    allCosts(supabase, grant.id, days.from, days.to),
    loadCategories(supabase),
    getShow(),
  ]);
  // One bill can be several costs of the grant; its photo is printed once.
  const kept = [...new Map(costs.filter((c) => c.files > 0).map((c) => [c.source_id, c])).values()];
  const page = pageFrom(query.page);
  const shown = pageOf(kept, page);
  const files = await filesOf(
    supabase,
    shown.map((c) => c.source_id),
  );
  const signed = await signedFiles(files.map((f) => f.file));
  const names = costNames(categories);
  return (
    <>
      <ReportHead grant={grant} days={days} here="/receipts" />
      {kept.length === 0 ? (
        <p className="text-muted">{W.noReceipts}</p>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4 print:hidden">
            <p className="text-muted">{W.receiptPagesAbout}</p>
            <PrintButton />
          </div>
          <ul className="grid gap-5 md:grid-cols-2 print:block">
            {shown.flatMap((c) =>
              files
                .filter((f) => f.of === c.source_id)
                .flatMap(({ file }) => {
                  const found = signed.find((s) => s.id === file);
                  if (!found) return [];
                  const title = W.receiptOf(c.entry_no);
                  return (
                    <li
                      key={file}
                      className={`${CARD} overflow-hidden print:mb-0 print:break-after-page print:border-0 print:shadow-none`}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-border px-4 py-3">
                        <h2 className="font-display text-lg font-bold">{title}</h2>
                        <p className="tabular-nums">{show.money(c.minor, c.currency)}</p>
                        <p className="w-full text-sm text-muted">
                          {[show.day(c.entry_date), names(c), c.contact].filter(Boolean).join(", ")}
                        </p>
                      </div>
                      {found.picture ? (
                        // eslint-disable-next-line @next/next/no-img-element -- a private file with an address for five minutes
                        <img
                          src={found.url}
                          alt={title}
                          className="mx-auto max-h-[36rem] w-auto print:max-h-[24cm]"
                        />
                      ) : (
                        <p className="px-4 py-5">
                          <a
                            href={found.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-[3px]"
                          >
                            {W.openFile}
                          </a>
                        </p>
                      )}
                    </li>
                  );
                }),
            )}
          </ul>
          <div className="print:hidden">
            <Pages
              label={W.receiptPages}
              page={page}
              total={kept.length}
              hrefFor={pageHref(`/grants/${grant.id}/report/receipts`, days)}
            />
          </div>
        </>
      )}
    </>
  );
}
