import { date } from "@corex/product/format";
import { cleanSearch } from "@corex/product/search";
import { Badge } from "@corex/ui/components/badge";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Card } from "@corex/ui/components/card";
import { Award, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getBranches } from "@/lib/branches";
import {
  type Certificate,
  isKind,
  type Kind,
  kindOf,
  KINDS,
  paper,
  stateOf,
} from "@/lib/certificates";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Certificates" };

export default async function CertificatesPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; q?: string; page?: string }>;
}) {
  const { supabase } = await requireRoles(OFFICE);
  const [params, branches] = await Promise.all([searchParams, getBranches()]);
  const show = params.show === "waiting" || isKind(params.show) ? params.show : "all";
  const search = cleanSearch(params.q ?? "");
  const page = pageFrom(params.page);
  const list = (head: boolean) => {
    const query = supabase.rpc("certificate_list", {}, { count: "exact", head });
    return branches.current ? query.eq("branch_id", branches.current.id) : query;
  };
  let query = list(false);
  if (show === "waiting") query = query.eq("status", "waiting");
  if (isKind(show)) query = query.eq("kind", show);
  if (search) {
    const words = search.replace(/\s+/g, "*");
    query = query.or(
      `name.ilike.*${words}*,partner.ilike.*${words}*,number.ilike.*${search.replace(/\s+/g, "-")}*`,
    );
  }
  const [found, waiting] = await Promise.all([
    query
      .order("created_at", { ascending: false })
      .order("id")
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    list(true).eq("status", "waiting"),
  ]);
  for (const { error } of [found, waiting]) if (error) throw new Error(error.message);
  const certificates = (found.data ?? []) as Certificate[];
  const href = (more: { show?: string; page?: number }) => {
    const next = new URLSearchParams({
      ...((more.show ?? show) === "all" ? {} : { show: more.show ?? show }),
      ...(search ? { q: search } : {}),
      ...(more.page ? { page: String(more.page) } : {}),
    }).toString();
    return next ? `/certificates?${next}` : "/certificates";
  };
  return (
    <>
      <PageHeader
        title="Certificates"
        description="Baptism, child dedication, marriage and membership"
        actions={
          <Link href="/certificates/new" className={buttonVariants({ variant: "accent" })}>
            <Plus aria-hidden="true" />
            New certificate
          </Link>
        }
      />
      <TabLinks
        label="Certificates"
        className="mb-5"
        tabs={[
          { href: href({ show: "all" }), label: "All", active: show === "all" },
          {
            href: href({ show: "waiting" }),
            label: `To sign (${waiting.count ?? 0})`,
            active: show === "waiting",
          },
          ...(Object.keys(KINDS) as Kind[]).map((k) => ({
            href: href({ show: k }),
            label: KINDS[k].label,
            active: show === k,
          })),
        ]}
      />
      <form role="search" className="mb-5 flex max-w-md items-end gap-2">
        {show !== "all" ? <input type="hidden" name="show" value={show} /> : null}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Label htmlFor="q">Name or number</Label>
          <Input id="q" name="q" type="search" defaultValue={search} key={search} />
        </div>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      {certificates.length === 0 ? (
        <EmptyState
          icon={<Award />}
          title={search || show !== "all" ? "Nothing found" : "No certificates yet"}
          description={
            search || show !== "all"
              ? "Try another name or another tab."
              : "The secretary writes one, a pastor signs it, then it is printed."
          }
        />
      ) : (
        <Card className="max-w-4xl p-2">
          <ul className="divide-y divide-border-subtle">
            {certificates.map((c) => {
              const state = stateOf(c.status);
              return (
                <li key={c.id}>
                  <Link
                    href={`/certificates/${c.id}`}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg px-3 py-3 hover:bg-surface"
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold break-words text-primary">
                        {paper(c).name}
                      </span>
                      <span className="block text-sm text-ink-soft">
                        {KINDS[kindOf(c.kind)].label}, {date(c.held_on)}, {c.number}
                      </span>
                    </span>
                    <Badge variant={state.tone}>{state.short}</Badge>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Pagination
        page={page}
        total={found.count ?? 0}
        hrefFor={(p) => href({ page: p })}
        className="mt-5"
      />
    </>
  );
}
