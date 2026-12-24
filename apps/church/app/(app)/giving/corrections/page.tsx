import { rows } from "@corex/product/queries";
import { Card } from "@corex/ui/components/card";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { FilePenLine } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CorrectionList, GivingTabs } from "@/components/giving-parts";
import { getBranches } from "@/lib/branches";
import type { Correction } from "@/lib/giving";
import { givingAccess } from "@/lib/giving-access";
import { getSettings } from "@/lib/org";

export const metadata: Metadata = { title: "Corrections" };

export default async function CorrectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const access = await givingAccess();
  if (!access.totals) redirect("/giving");
  const [settings, branches, params] = await Promise.all([
    getSettings(),
    getBranches(),
    searchParams,
  ]);
  const page = pageFrom(params.page);
  let query = access.supabase.rpc("correction_list", {}, { count: "exact" });
  if (branches.current) query = query.eq("branch_id", branches.current.id);
  const list = await query
    .order("asked_at", { ascending: false })
    .order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const corrections = list.error?.code === "PGRST103" ? [] : (rows(list) as Correction[]);
  return (
    <>
      <PageHeader
        title="Corrections"
        description="A closed day never changes. What was wrong is asked by the treasurer, approved by a pastor, and dated the day it is approved."
      />
      <GivingTabs access={access} here="/giving/corrections" />
      {corrections.length === 0 ? (
        <EmptyState
          icon={<FilePenLine />}
          title="No corrections"
          description={
            access.treasurer
              ? "Open a closed day to correct its count or one of its envelopes."
              : "When the treasurer asks for one, you approve or refuse it here."
          }
        />
      ) : (
        <>
          <Card className="p-5">
            <CorrectionList
              corrections={corrections}
              access={access}
              timezone={settings.timezone}
            />
          </Card>
          <Pagination
            page={page}
            total={list.count ?? 0}
            hrefFor={(p) => (p > 1 ? `/giving/corrections?page=${p}` : "/giving/corrections")}
            className="mt-5"
          />
        </>
      )}
    </>
  );
}
