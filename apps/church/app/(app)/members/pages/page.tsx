import { date } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Card } from "@corex/ui/components/card";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { Smartphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SendPage } from "@/components/send-page";
import { getBranches } from "@/lib/branches";
import { demoInstance } from "@/lib/demo";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import type { Database } from "@/lib/supabase";

export const metadata: Metadata = { title: "Members' own pages" };

type Row = Omit<
  Database["church"]["Functions"]["members_without_page"]["Returns"][number],
  "sent_on"
> & { sent_on: string | null };

/** Members with a phone number whose page is not open anywhere yet, to send them the link. */
export default async function MemberPagesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { supabase } = await requireRoles(OFFICE);
  const [branches, params] = await Promise.all([getBranches(), searchParams]);
  const page = pageFrom(params.page);
  const query = supabase.rpc("members_without_page", {}, { count: "exact" });
  const list = await (branches.current ? query.eq("branch_id", branches.current.id) : query)
    .order("sorted")
    .order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const members = list.error?.code === "PGRST103" ? [] : (rows(list) as Row[]);
  const total = list.count ?? 0;
  return (
    <>
      <PageHeader
        title="Members' own pages"
        description="Each member can have their card, giving, events and the Bible on their phone. Send the link to one person at a time."
      />
      {members.length === 0 ? (
        <EmptyState
          icon={<Smartphone />}
          title="Nobody is left"
          description="Every active member with a phone number has their page, or asked for no messages."
        />
      ) : (
        <Card className="max-w-3xl p-5">
          <h2 className="text-lg font-bold">
            {total.toLocaleString("en-US")} {total === 1 ? "member has" : "members have"} no page
            yet
          </h2>
          <ul className="flex flex-col divide-y divide-border-subtle">
            {members.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
                <Initials name={m.name} />
                <div className="min-w-0 flex-1 basis-40">
                  <Link
                    href={`/members/${m.id}`}
                    className="-my-2.5 inline-flex min-h-11 items-center py-2.5 font-semibold break-words text-primary underline-offset-4 hover:underline"
                  >
                    {m.name}
                  </Link>
                  <p className="text-sm text-ink-soft">
                    {m.number}
                    {m.sent_on ? `, link made ${date(m.sent_on)}` : ""}
                  </p>
                </div>
                <SendPage id={m.id} name={m.name} demo={Boolean(demoInstance())} />
              </li>
            ))}
          </ul>
          <Pagination
            page={page}
            total={total}
            pageSize={PAGE_SIZE}
            hrefFor={(n) => `/members/pages?page=${n}`}
          />
        </Card>
      )}
    </>
  );
}
