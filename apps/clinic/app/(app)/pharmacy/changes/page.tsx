import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Pagination, pageFrom } from "@corex/ui/components/pagination";
import { cn } from "@corex/ui/lib/utils";
import { ClipboardCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PharmacyTabs } from "@/components/pharmacy-tabs";
import { loadMoves, MOVE_KINDS, StockHistory } from "@/components/stock-history";
import { getFeatures, requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { PHARMACIST, PHARMACY_VIEW } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Stock changes" };

type Props = { searchParams: Promise<{ kind?: string; page?: string }> };

const LABEL = {
  count: "Counts that differed",
  delivery: "Deliveries",
  given: "Given out",
  undo: "Taken back",
} as const;

/** Every change of the stock with a name. A count that differed is what the Admin looks for. */
export default async function StockChangesPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(PHARMACY_VIEW);
  await requireFeature("pharmacy");
  const [{ timezone }, { on }, params] = await Promise.all([
    getSettings(),
    getFeatures(),
    searchParams,
  ]);
  const kind = MOVE_KINDS.find((k) => k === params.kind) ?? "count";
  const page = pageFrom(params.page);
  const moves = await loadMoves(supabase, { page, kind });
  return (
    <>
      <PageHeader
        title="Stock changes"
        description="Who changed the stock, and why. Nobody can change this list."
      />
      <PharmacyTabs
        active="changes"
        pharmacist={memberHas(member, PHARMACIST)}
        wards={on.has("wards")}
      />
      <nav aria-label="Which changes" className="mb-5 flex flex-wrap gap-2">
        {(["count", "delivery", "given", "undo"] as const).map((k) => (
          <Link
            key={k}
            href={`/pharmacy/changes?kind=${k}`}
            aria-current={k === kind ? "page" : undefined}
            className={cn(
              buttonVariants({ variant: "secondary", size: "sm" }),
              k === kind && "border-primary bg-tint text-primary-dark",
            )}
          >
            {LABEL[k]}
          </Link>
        ))}
      </nav>
      {moves.length ? (
        <StockHistory label={LABEL[kind]} moves={moves} timezone={timezone} names />
      ) : (
        <EmptyState
          icon={<ClipboardCheck />}
          title="Nothing here"
          description={
            kind === "count"
              ? "Every count so far was right."
              : "Changes appear here by themselves."
          }
        />
      )}
      <Pagination
        page={page}
        total={Number(moves[0]?.total ?? 0)}
        hrefFor={(n) => `/pharmacy/changes?kind=${kind}&page=${n}`}
      />
    </>
  );
}
