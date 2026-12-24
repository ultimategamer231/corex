import { Button, buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActivityList } from "@corex/product/components/activity-list";
import { activityFilters, AREAS, loadActivity } from "@/lib/activity";
import { requireEdition } from "@/lib/edition";
import { addDays } from "@/lib/home";
import { getSettings } from "@/lib/org";
import { rows } from "@/lib/queries";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Activity" };

type Props = { searchParams: Promise<Record<string, string | undefined>> };

/** Who did what in the school, for the Admin (CORE-03). Nobody can change this history. */
export default async function ActivityPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(["super_admin"]);
  requireEdition("highschool");
  const params = activityFilters(await searchParams);
  const { timezone } = await getSettings();
  const until = params.to ? `${addDays(params.to, 1)}T00:00:00Z` : undefined;
  const [{ entries, older }, staff] = await Promise.all([
    loadActivity(supabase, {
      ...params,
      ...(params.from ? { from: `${params.from}T00:00:00Z` } : {}),
      // "Older" continues inside the chosen days.
      ...((params.before ?? until) ? { before: params.before ?? until } : {}),
    }),
    supabase.rpc("staff_directory").then(rows),
  ]);
  const filtered = Boolean(params.from ?? params.to ?? params.person ?? params.area);
  const query = (extra: Record<string, string>) =>
    `/activity?${new URLSearchParams({
      ...(params.area ? { area: params.area } : {}),
      ...(params.person ? { person: params.person } : {}),
      ...(params.from ? { from: params.from } : {}),
      ...(params.to ? { to: params.to } : {}),
      ...extra,
    }).toString()}`;
  return (
    <>
      <PageHeader
        title="Activity"
        description="Who changed what, and when. This history cannot be edited or deleted."
      />
      <form className="mb-6 flex flex-wrap items-end gap-3" aria-label="Narrow the activity">
        <div className="flex w-64 max-w-full flex-col gap-1.5">
          <Label htmlFor="area">What</Label>
          <Select id="area" name="area" defaultValue={params.area ?? ""}>
            <option value="">All changes</option>
            {Object.entries(AREAS).map(([key, a]) => (
              <option key={key} value={key}>
                {a.label}
              </option>
            ))}
            <option value="sign-ins">Sign-ins</option>
          </Select>
        </div>
        <div className="flex w-56 max-w-full flex-col gap-1.5">
          <Label htmlFor="person">Who</Label>
          <Select id="person" name="person" defaultValue={params.person ?? ""}>
            <option value="">Everyone</option>
            {staff.map((s) => (
              <option key={s.user_id} value={s.user_id}>
                {s.display_name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex w-40 flex-col gap-1.5">
          <Label htmlFor="from">From</Label>
          <Input id="from" name="from" type="date" defaultValue={params.from} />
        </div>
        <div className="flex w-40 flex-col gap-1.5">
          <Label htmlFor="to">To</Label>
          <Input id="to" name="to" type="date" defaultValue={params.to} />
        </div>
        <Button type="submit" variant="secondary">
          Show
        </Button>
      </form>
      {entries.length > 0 ? (
        <ActivityList entries={entries} timezone={timezone} />
      ) : (
        <EmptyState
          icon={<History />}
          title={filtered ? "Nothing matches" : "Nothing yet"}
          description={
            filtered
              ? "Choose other days, another person or all changes."
              : "Every change people make from now on is listed here."
          }
        />
      )}
      {params.before || older ? (
        <nav aria-label="Pages" className="mt-6 flex flex-wrap gap-2">
          {params.before ? (
            <Link className={buttonVariants({ variant: "secondary" })} href={query({})}>
              Back to the newest
            </Link>
          ) : null}
          {older ? (
            <Link
              className={buttonVariants({ variant: "secondary" })}
              href={query({ before: older })}
            >
              Show older
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
