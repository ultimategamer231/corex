import { money } from "@corex/product/format";
import { AttentionList, type AttentionItem } from "@corex/ui/components/dashboard";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { CalendarCheck, ChartColumn, Check, Clock, HandCoins, Users } from "lucide-react";
import Link from "next/link";
import { OpenBranch } from "@/components/branch-switcher";
import { AllMovesLink, MoveRow } from "@/components/moves";
import { Panel } from "@/components/panel";
import { branchWeek, type Offering, offeringOf } from "@/lib/branch-week";
import { longDay } from "@/lib/door";
import { moves } from "@/lib/moves";
import { HEAD, OFFICE } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";

const number = (n: number) => n.toLocaleString("en-US");
/** Moves on the dashboard; the rest are on their own page. */
const MOVES = 3;

/** The dashboard of somebody who looks at several branches together (CHU-19). */
export async function AllBranches({
  title,
  today,
  needs,
}: {
  title: string;
  today: string;
  needs: AttentionItem[];
}) {
  const { supabase, member } = await getSession();
  const office = memberHas(member, OFFICE);
  const [{ sunday, branches }, moving] = await Promise.all([
    branchWeek(supabase, today),
    office ? moves() : null,
  ]);
  const sum = (of: (b: (typeof branches)[number]) => number) =>
    branches.reduce((n, b) => n + of(b), 0);
  const seesMoney = branches.some((b) => b.lrd_minor !== null);
  const week = `Week to ${longDay(sunday)}`;
  return (
    <>
      <PageHeader
        title={title}
        description={longDay(today)}
        actions={
          <Link
            href="/reports?report=branches&part=months"
            className={buttonVariants({ variant: "secondary" })}
          >
            <ChartColumn aria-hidden="true" />
            Compare months
          </Link>
        }
      />
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <Stat
            label="Members"
            value={number(sum((b) => b.members))}
            detail={`In ${branches.length} branches`}
            icon={<Users />}
            href="/members"
          />
          <Stat
            label="Last main service"
            value={number(sum((b) => b.last_people))}
            detail={week}
            icon={<CalendarCheck />}
            href={office ? "/attendance" : undefined}
          />
          {seesMoney ? (
            <Stat
              label="Giving that week"
              value={money(
                sum((b) => b.usd_minor ?? 0),
                "USD",
              )}
              detail={money(
                sum((b) => b.lrd_minor ?? 0),
                "LRD",
              )}
              icon={<HandCoins />}
              href="/giving"
              className="max-lg:col-span-2"
            />
          ) : null}
        </div>
        <TableScroll label="Branches" className="hidden md:block">
          <Table>
            <thead>
              <tr>
                <Th>Branch</Th>
                <Th className="text-right">Members</Th>
                <Th className="text-right">Last service</Th>
                {seesMoney ? (
                  <>
                    <Th className="text-right">US dollars</Th>
                    <Th className="text-right">Liberian dollars</Th>
                  </>
                ) : null}
                <Th>Offering</Th>
              </tr>
            </thead>
            <tbody>
              {branches.map((b) => (
                <tr key={b.branch_id}>
                  <Td>
                    <OpenBranch id={b.branch_id}>{b.name}</OpenBranch>
                    <Pastors branch={b} />
                  </Td>
                  <Td className="text-right tabular-nums">{number(b.members)}</Td>
                  <Td className="text-right tabular-nums">{number(b.last_people)}</Td>
                  {seesMoney ? (
                    <>
                      <Td className="text-right whitespace-nowrap tabular-nums">
                        {money(b.usd_minor ?? 0, "USD")}
                      </Td>
                      <Td className="text-right whitespace-nowrap tabular-nums">
                        {money(b.lrd_minor ?? 0, "LRD")}
                      </Td>
                    </>
                  ) : null}
                  <Td>
                    <OfferingBadge state={offeringOf(b)} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
        <CardList label="Branches">
          {branches.map((b) => (
            <CardListItem
              key={b.branch_id}
              title={<OpenBranch id={b.branch_id}>{b.name}</OpenBranch>}
              badge={<OfferingBadge state={offeringOf(b)} />}
            >
              <span>{number(b.members)} members</span>
              <span>{number(b.last_people)} last service</span>
              {seesMoney ? (
                <>
                  <span>{money(b.usd_minor ?? 0, "USD")}</span>
                  <span>{money(b.lrd_minor ?? 0, "LRD")}</span>
                </>
              ) : null}
            </CardListItem>
          ))}
        </CardList>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <AttentionList id="needs" title="Needs you" items={needs} />
          <div className="flex min-w-0 flex-col gap-5">
            {moving ? (
              <Panel title="Moving to another branch" actions={<AllMovesLink />}>
                {moving.waiting.length === 0 ? (
                  <p className="text-[15px] text-muted">Nobody is waiting.</p>
                ) : (
                  <ul className="-my-1 flex flex-col divide-y divide-border-subtle">
                    {moving.waiting.slice(0, MOVES).map((m) => (
                      <MoveRow key={m.id} move={m} />
                    ))}
                  </ul>
                )}
              </Panel>
            ) : null}
            {memberHas(member, HEAD) ? <WhoSeesWhat /> : null}
          </div>
        </div>
      </div>
    </>
  );
}

function Pastors({ branch }: { branch: { is_main: boolean; pastors: string | null } }) {
  const text = [branch.is_main ? "Main branch" : null, branch.pastors].filter(Boolean).join(", ");
  return text ? <p className="-mt-2 pb-1 text-sm text-ink-soft">{text}</p> : null;
}

function OfferingBadge({ state }: { state: Offering }) {
  if (state === "none") return <Badge>None yet</Badge>;
  return state === "closed" ? (
    <Badge variant="brand">
      <Check aria-hidden="true" className="size-3.5" />
      Closed
    </Badge>
  ) : (
    <Badge variant="warning">
      <Clock aria-hidden="true" className="size-3.5" />
      Count waiting
    </Badge>
  );
}

function WhoSeesWhat() {
  return (
    <Panel
      title="Who sees what"
      actions={
        <Link
          href="/settings?tab=users"
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          Users
        </Link>
      }
    >
      <dl className="flex flex-col divide-y divide-border-subtle text-[15px]">
        <div className="pb-3">
          <dt className="font-semibold">Head pastor, and whoever works in every branch</dt>
          <dd className="text-sm text-ink-soft">All branches, together or one by one</dd>
        </div>
        <div className="pt-3">
          <dt className="font-semibold">Branch pastor, secretary, treasurer, ushers</dt>
          <dd className="text-sm text-ink-soft">Their own branch only</dd>
        </div>
      </dl>
    </Panel>
  );
}
