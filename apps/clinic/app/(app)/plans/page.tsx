import { date, money, personName } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, Pagination, pageFrom } from "@corex/ui/components/pagination";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { ClipboardList } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import {
  doneCount,
  type Plan,
  PLAN_COLUMNS,
  PLAN_STATUS,
  planSummary,
  planTotal,
} from "@/lib/plans";
import { PATIENT_LIST } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Treatment plans" };

const TABS = {
  answer: { label: "Waiting for an answer", statuses: ["offered", "thinking"] },
  running: { label: "Running", statuses: ["accepted"] },
  over: { label: "Over", statuses: ["finished", "declined", "stopped"] },
} as const;
type Tab = keyof typeof TABS;
const EMPTY: Record<Tab, string> = {
  answer: "Every patient has answered. A doctor makes a plan in the visit.",
  running: "No patient is in the middle of a plan.",
  over: "No plan is over yet.",
};

type Props = { searchParams: Promise<{ tab?: string; page?: string }> };
type Row = Plan & {
  patients: {
    patient_number: string;
    first_name: string;
    middle_name: string | null;
    last_name: string;
  } | null;
};

/** Care over several visits: who has to answer, and who is on the way (CLN-19). */
export default async function PlansPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(PATIENT_LIST);
  await requireFeature("treatment_plans");
  const { timezone } = await getSettings();
  const params = await searchParams;
  const tab: Tab = params.tab === "running" || params.tab === "over" ? params.tab : "answer";
  const page = pageFrom(params.page);
  const result = await supabase
    .from("treatment_plans")
    .select(`${PLAN_COLUMNS}, patients(patient_number, first_name, middle_name, last_name)`, {
      count: "exact",
    })
    .in("status", [...TABS[tab].statuses])
    .order("created_at", { ascending: false })
    .order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const plans = rows(result) as unknown as Row[];
  return (
    <>
      <PageHeader
        title="Treatment plans"
        description="Care over several visits. Nothing is billed before the patient says yes."
      />
      <div className="flex flex-col gap-6">
        <TabLinks
          label="Treatment plans"
          tabs={(Object.keys(TABS) as Tab[]).map((t) => ({
            href: `/plans?tab=${t}`,
            label: TABS[t].label,
            active: t === tab,
          }))}
        />
        {plans.length === 0 ? (
          <EmptyState icon={<ClipboardList />} title="Nothing here" description={EMPTY[tab]} />
        ) : (
          <>
            <TableScroll label={TABS[tab].label}>
              <Table>
                <thead>
                  <tr>
                    <Th>Patient</Th>
                    <Th>Treatment</Th>
                    <Th className="hidden text-right sm:table-cell">Price</Th>
                    <Th className="hidden sm:table-cell">Where it stands</Th>
                  </tr>
                </thead>
                <tbody>
                  {plans.map((p) => {
                    const state = PLAN_STATUS[p.status];
                    const price = money(planTotal(p.plan_items), p.currency);
                    const done = p.plan_sessions.length
                      ? `${doneCount(p.plan_sessions)} of ${p.plan_sessions.length} sessions done`
                      : "";
                    const badge = <Badge variant={state?.variant}>{state?.label}</Badge>;
                    return (
                      <tr key={p.id}>
                        <Td>
                          <Link
                            className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline"
                            href={`/plans/${p.id}`}
                          >
                            {p.patients ? personName(p.patients) : "Patient"}
                          </Link>
                          <p className="text-sm whitespace-nowrap text-muted">
                            {p.patients?.patient_number}, {date(p.created_at, timezone)}
                          </p>
                          <span className="mt-1 inline-block sm:hidden">{badge}</span>
                        </Td>
                        <Td>
                          {planSummary(p.plan_items)}
                          <p className="text-sm text-muted sm:hidden">
                            {[price, tab === "running" ? done : ""].filter(Boolean).join(", ")}
                          </p>
                        </Td>
                        <Td className="hidden text-right whitespace-nowrap sm:table-cell">
                          {price}
                        </Td>
                        <Td className="hidden sm:table-cell">
                          {badge}
                          {tab === "answer" || !done ? null : (
                            <p className="mt-1 text-sm text-muted">{done}</p>
                          )}
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </TableScroll>
            <Pagination
              page={page}
              total={result.count ?? 0}
              hrefFor={(n) => `/plans?tab=${tab}&page=${n}`}
            />
          </>
        )}
      </div>
    </>
  );
}
