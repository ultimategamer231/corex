import { date } from "@corex/product/format";
import { ShareList } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Stars } from "@/components/stars";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Ratings" };

const SHOW = { all: "All", words: "With a comment", low: "3 stars or less" } as const;
type Show = keyof typeof SHOW;

export default async function RatingsPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; page?: string }>;
}) {
  const { supabase } = await requireRoles(MANAGER);
  const params = await searchParams;
  const show: Show = params.show === "words" || params.show === "low" ? params.show : "all";
  const page = pageFrom(params.page);
  let query = supabase
    .from("ratings")
    .select("id, guest_id, date, stars, comment, guests(name, erased_at)", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id");
  if (show === "words") query = query.not("comment", "is", null);
  if (show === "low") query = query.lte("stars", 3);
  const [list, counts] = await Promise.all([
    query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    Promise.all(
      [5, 4, 3, 2, 1].map(async (stars) => {
        const { count, error } = await supabase
          .from("ratings")
          .select("id", { count: "exact", head: true })
          .eq("stars", stars);
        if (error) throw new Error(error.message);
        return { stars, count: count ?? 0 };
      }),
    ),
  ]);
  // A page past the end is an empty list, not a fault.
  if (list.error && list.error.code !== "PGRST103") throw new Error(list.error.message);
  const ratings = list.data ?? [];
  const all = counts.reduce((sum, c) => sum + c.count, 0);
  const average = counts.reduce((sum, c) => sum + c.stars * c.count, 0) / Math.max(1, all);
  return (
    <>
      <PageHeader
        title="Ratings"
        description={
          all > 0
            ? `${average.toFixed(1)} of 5 stars, from ${all} ${all === 1 ? "rating" : "ratings"}. Only you and your managers see them.`
            : "What guests say after a visit. Only you and your managers see it."
        }
      />
      <TabLinks
        label="Show"
        className="mb-6"
        tabs={Object.entries(SHOW).map(([key, label]) => ({
          href: key === "all" ? "/ratings" : `/ratings?show=${key}`,
          label,
          active: key === show,
        }))}
      />
      {ratings.length === 0 ? (
        <EmptyState
          icon={<Star />}
          title={all === 0 ? "No ratings yet" : "None here"}
          description={
            all === 0
              ? "Guests rate a visit from their own stamp card."
              : "Choose another tab to see the rest."
          }
        />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
          <div className="flex min-w-0 flex-col gap-5">
            <ul className="flex flex-col divide-y divide-border-subtle rounded-xl border border-border bg-background">
              {ratings.map((r) => (
                <li key={r.id} className="flex flex-col gap-1 p-4">
                  <div className="flex flex-wrap items-center gap-x-4">
                    <Stars value={r.stars} />
                    {r.guests?.erased_at ? (
                      <span className="inline-flex min-h-11 items-center">{r.guests.name}</span>
                    ) : (
                      <Link
                        href={`/guests/${r.guest_id}`}
                        className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                      >
                        {r.guests?.name}
                      </Link>
                    )}
                    <span className="text-sm text-muted">{date(r.date)}</span>
                  </div>
                  {r.comment ? <p className="break-words text-ink-soft">{r.comment}</p> : null}
                </li>
              ))}
            </ul>
            <Pagination
              page={page}
              total={list.count ?? 0}
              hrefFor={(p) => `/ratings?show=${show}&page=${p}`}
            />
          </div>
          <ShareList
            id="spread"
            title="All ratings"
            empty="None yet"
            rows={counts.map((c) => ({
              label: `${c.stars} ${c.stars === 1 ? "star" : "stars"}`,
              value: c.count,
            }))}
          />
        </div>
      )}
    </>
  );
}
