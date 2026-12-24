import { formatPhone } from "@corex/core/phone";
import { todayIso } from "@corex/product/format";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { ArrowLeftRight, FileUp, QrCode, Search, Smartphone, UserPlus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MemberNames } from "@/components/member-names";
import { StateBadge } from "@/components/state-badge";
import { churchBranches, getBranches } from "@/lib/branches";
import { shortDay } from "@/lib/door";
import {
  isShow,
  memberQuery,
  type MemberRow,
  memberState,
  monthYear,
  SHOW,
  type Show,
} from "@/lib/members";
import { getSettings } from "@/lib/org";
import { COUNTERS, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Members" };

type Params = { q?: string; show?: string; page?: string };

const linkTo = (params: { q?: string; show?: Show; page?: number }, path = "/members") => {
  const query = new URLSearchParams();
  if (params.q) query.set("q", params.q);
  if (params.show && params.show !== "all") query.set("show", params.show);
  if (params.page && params.page > 1) query.set("page", String(params.page));
  return query.size > 0 ? `${path}?${query}` : path;
};

export default async function MembersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, member } = await requireRoles(COUNTERS);
  if (!memberHas(member, OFFICE)) return <MemberNames search={(await searchParams).q} />;
  const [settings, branches, everywhere, params] = await Promise.all([
    getSettings(),
    getBranches(),
    churchBranches(),
    searchParams,
  ]);
  const search = typeof params.q === "string" ? params.q : "";
  const show = isShow(params.show) ? params.show : "all";
  const page = pageFrom(params.page);
  const today = todayIso(settings.timezone);
  const filter = { search, today, branches };
  const [list, ...counts] = await Promise.all([
    memberQuery(supabase, { ...filter, show }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    ...(Object.keys(SHOW) as Show[]).map(async (key) => ({
      key,
      count: (await memberQuery(supabase, { ...filter, show: key }, { head: true })).count ?? 0,
    })),
  ]);
  // A page past the end is an empty list, not a fault.
  if (list.error && list.error.code !== "PGRST103") throw new Error(list.error.message);
  const members = (list.data ?? []) as MemberRow[];
  const total = list.count ?? 0;
  const everyone = counts.find((c) => c.key === "all")?.count ?? 0;
  const branchName = (id: string) => branches.all.find((b) => b.id === id)?.name ?? "";
  const showBranch = branches.several && !branches.current;
  return (
    <>
      <PageHeader
        title="Members"
        description={
          search
            ? `${total.toLocaleString("en-US")} found for "${search}"`
            : `${everyone.toLocaleString("en-US")} ${everyone === 1 ? "person" : "people"}${branches.several && branches.current ? ` in ${branches.current.name}` : ""}`
        }
        actions={
          <>
            <Link href="/members/import" className={buttonVariants({ variant: "secondary" })}>
              <FileUp aria-hidden="true" />
              Import from Excel
            </Link>
            {total > 0 ? (
              <a
                href={linkTo({ q: search, show }, "/members/cards")}
                className={buttonVariants({ variant: "secondary" })}
              >
                <QrCode aria-hidden="true" />
                Print cards
              </a>
            ) : null}
            <Link href="/members/pages" className={buttonVariants({ variant: "secondary" })}>
              <Smartphone aria-hidden="true" />
              Their own pages
            </Link>
            {everywhere.length > 1 ? (
              <Link href="/members/moves" className={buttonVariants({ variant: "secondary" })}>
                <ArrowLeftRight aria-hidden="true" />
                Moving
              </Link>
            ) : null}
            <Link href="/members/new" className={buttonVariants({ variant: "accent" })}>
              <UserPlus aria-hidden="true" />
              Add a member
            </Link>
          </>
        }
      />
      <form className="mb-4 flex items-end gap-3" role="search" aria-label="Find a member">
        {show !== "all" ? <input type="hidden" name="show" value={show} /> : null}
        <div className="flex max-w-md min-w-0 flex-1 flex-col gap-1.5">
          <Label htmlFor="q">Name, number or phone</Label>
          <Input id="q" name="q" type="search" defaultValue={search} />
        </div>
        <Button type="submit" variant="secondary">
          <Search aria-hidden="true" />
          Find
        </Button>
      </form>
      <nav aria-label="Show" className="mb-5">
        <ul className="flex flex-wrap gap-2">
          {counts.map(({ key, count }) => (
            <li key={key}>
              <Link
                href={linkTo({ q: search, show: key })}
                aria-current={key === show ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-[15px] font-semibold",
                  key === show
                    ? "border-primary bg-tint text-primary-dark"
                    : "border-border bg-background text-ink-soft hover:border-border-strong",
                )}
              >
                {SHOW[key]}
                <span className="font-normal">{count.toLocaleString("en-US")}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {members.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={search || show !== "all" ? "Nobody found" : "No members yet"}
          description={
            search || show !== "all"
              ? "Try another name, or show everyone."
              : "Bring in your list from Excel, or add the first member by hand."
          }
          action={
            search || show !== "all" ? (
              <Link href="/members" className={buttonVariants({ variant: "secondary" })}>
                Show everyone
              </Link>
            ) : (
              <Link href="/members/import" className={buttonVariants({ variant: "primary" })}>
                Import from Excel
              </Link>
            )
          }
        />
      ) : (
        <>
          <TableScroll label="Members" className="hidden md:block">
            <Table>
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th>Phone</Th>
                  {showBranch ? <Th>Branch</Th> : null}
                  <Th>Department</Th>
                  <Th>Member since</Th>
                  <Th>Last seen</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id}>
                    <Td>
                      <div className="flex items-center gap-3">
                        <Initials name={m.name} />
                        <div className="min-w-0">
                          <Link
                            href={`/members/${m.id}`}
                            className="inline-flex min-h-11 items-center py-2 font-semibold text-primary underline-offset-4 hover:underline"
                          >
                            {m.name}
                          </Link>
                          <p className="-mt-2 text-sm whitespace-nowrap text-muted">{m.number}</p>
                        </div>
                      </div>
                    </Td>
                    <Td className="whitespace-nowrap">
                      {m.phone ? formatPhone(m.phone) : <span className="text-muted">None</span>}
                    </Td>
                    {showBranch ? <Td>{branchName(m.branch_id)}</Td> : null}
                    <Td>{m.departments ?? <span className="text-muted">None yet</span>}</Td>
                    <Td className="whitespace-nowrap">{monthYear(m.joined_on)}</Td>
                    <Td className="whitespace-nowrap">
                      {m.last_seen ? (
                        shortDay(m.last_seen)
                      ) : (
                        <span className="text-muted">Not yet</span>
                      )}
                    </Td>
                    <Td>
                      <StateBadge state={memberState(m, today)} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableScroll>
          <CardList label="Members">
            {members.map((m) => (
              <CardListItem
                key={m.id}
                title={
                  <Link
                    href={`/members/${m.id}`}
                    className="inline-flex min-h-11 items-center font-semibold text-primary"
                  >
                    {m.name}
                  </Link>
                }
                badge={<StateBadge state={memberState(m, today)} />}
              >
                <span>{m.number}</span>
                {m.phone ? <span>{formatPhone(m.phone)}</span> : null}
                {showBranch ? <span>{branchName(m.branch_id)}</span> : null}
                {m.departments ? <span>{m.departments}</span> : null}
                {m.last_seen ? <span>Last seen {shortDay(m.last_seen)}</span> : null}
              </CardListItem>
            ))}
          </CardList>
          <Pagination
            page={page}
            total={total}
            hrefFor={(p) => linkTo({ q: search, show, page: p })}
            className="mt-5"
          />
        </>
      )}
    </>
  );
}
