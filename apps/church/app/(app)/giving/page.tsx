import type { Currency } from "@corex/core/money";
import { money, todayIso } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { Calculator, HandCoins } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FormField } from "@/components/action-form";
import { BranchField } from "@/components/branch-field";
import { FormDialog } from "@/components/form-dialog";
import { CheckPayment, GiftRow, GivingTabs, NamesNotice } from "@/components/giving-parts";
import { Panel } from "@/components/panel";
import { getBranches } from "@/lib/branches";
import { longDay, shortDay } from "@/lib/door";
import { CURRENCY_NAME, type Gift, inOrder } from "@/lib/giving";
import { givingAccess } from "@/lib/giving-access";
import { getSettings } from "@/lib/org";
import { openDay } from "./actions";

export const metadata: Metadata = { title: "Giving" };

/** The payments shown beside the days; the rest are on their own page. */
const FIRST = 5;

export default async function GivingPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const access = await givingAccess();
  const { supabase } = access;
  const [settings, branches, params] = await Promise.all([
    getSettings(),
    getBranches(),
    searchParams,
  ]);
  const today = todayIso(settings.timezone);
  const branch = branches.current?.id ?? null;
  const page = pageFrom(params.page);
  let query = supabase
    .from("giving_days")
    .select("id, branch_id, held_on, status", { count: "exact" })
    .order("held_on", { ascending: false })
    .order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (branch) query = query.eq("branch_id", branch);
  let toCheck = access.treasurer
    ? supabase.rpc("gift_list", { p_status: "waiting" }, { count: "exact" })
    : null;
  if (branch) toCheck = toCheck?.eq("branch_id", branch) ?? null;
  const [list, waiting] = await Promise.all([
    query,
    toCheck?.order("given_on").order("id").limit(FIRST),
  ]);
  // A page past the end is an empty list, not a fault.
  if (list.error && list.error.code !== "PGRST103") throw new Error(list.error.message);
  const days = list.data ?? [];
  const totals = access.totals
    ? await selectAll((from, to) =>
        supabase
          .from("day_totals")
          .select("day_id, type_id, currency, amount_minor")
          .in(
            "day_id",
            days.map((d) => d.id),
          )
          .order("day_id")
          .order("type_id")
          .order("currency")
          .range(from, to),
      )
    : [];
  const currencies = inOrder(settings.enabledCurrencies);
  const total = (day: string, currency: Currency) =>
    totals
      .filter((t) => t.day_id === day && t.currency === currency)
      .reduce((sum, t) => sum + t.amount_minor, 0);
  const showBranch = branches.several && !branches.current;
  const branchName = (id: string) => branches.all.find((b) => b.id === id)?.name ?? "";
  const payments = waiting ? (rows(waiting) as Gift[]) : [];
  const status = (s: string) =>
    s === "closed" ? <Badge variant="brand">Closed</Badge> : <Badge variant="warning">Open</Badge>;
  return (
    <>
      <PageHeader
        title="Giving"
        description={
          access.totals
            ? "What was given, day by day. Two people count every offering."
            : "Count an offering from your own sign-in. You see the total once two of you agree."
        }
        actions={
          <FormDialog
            trigger={
              <>
                <Calculator aria-hidden="true" />
                Count an offering
              </>
            }
            variant="accent"
            title="Which day was it?"
            description="Everything given in cash that day is counted together."
            action={openDay}
            submit="Open the day"
          >
            <FormField name="date" label="Day" required>
              <Input type="date" defaultValue={today} max={today} />
            </FormField>
            <BranchField branches={branches} />
          </FormDialog>
        }
      />
      <GivingTabs access={access} here="/giving" />
      <div
        className={
          access.treasurer
            ? "grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]"
            : undefined
        }
      >
        <div className="flex min-w-0 flex-col gap-5">
          {days.length === 0 ? (
            <EmptyState
              icon={<HandCoins />}
              title="No offering counted yet"
              description="Open the day of the last service and count what was given."
            />
          ) : (
            <>
              <TableScroll label="Days" className="hidden md:block">
                <Table>
                  <thead>
                    <tr>
                      <Th>Day</Th>
                      {showBranch ? <Th>Branch</Th> : null}
                      {access.totals
                        ? currencies.map((c) => (
                            <Th key={c} className="text-right">
                              {CURRENCY_NAME[c]}
                            </Th>
                          ))
                        : null}
                      <Th>Status</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {days.map((d) => (
                      <tr key={d.id}>
                        <Td>
                          <Link
                            href={`/giving/${d.id}`}
                            className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                          >
                            {longDay(d.held_on)}
                          </Link>
                        </Td>
                        {showBranch ? <Td>{branchName(d.branch_id)}</Td> : null}
                        {access.totals
                          ? currencies.map((c) => (
                              <Td key={c} className="text-right whitespace-nowrap tabular-nums">
                                {d.status === "closed" ? (
                                  money(total(d.id, c), c)
                                ) : (
                                  <span className="text-muted">Not closed</span>
                                )}
                              </Td>
                            ))
                          : null}
                        <Td>{status(d.status)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableScroll>
              <CardList label="Days">
                {days.map((d) => (
                  <CardListItem
                    key={d.id}
                    title={
                      <Link
                        href={`/giving/${d.id}`}
                        className="inline-flex min-h-11 items-center font-semibold text-primary"
                      >
                        {longDay(d.held_on)}
                      </Link>
                    }
                    badge={status(d.status)}
                  >
                    {showBranch ? <span>{branchName(d.branch_id)}</span> : null}
                    {access.totals && d.status === "closed"
                      ? currencies.map((c) => (
                          <span key={c} className="font-semibold tabular-nums">
                            {money(total(d.id, c), c)}
                          </span>
                        ))
                      : null}
                  </CardListItem>
                ))}
              </CardList>
              <Pagination
                page={page}
                total={list.count ?? 0}
                hrefFor={(p) => (p > 1 ? `/giving?page=${p}` : "/giving")}
              />
            </>
          )}
        </div>
        {access.treasurer ? (
          <Panel
            title="Payments to check"
            actions={
              waiting?.count ? <Badge variant="warning">{waiting.count} waiting</Badge> : undefined
            }
          >
            {payments.length === 0 ? (
              <p className="text-[15px] text-muted">
                Nothing is waiting. Mobile money and bank payments count after you check them.
              </p>
            ) : (
              <>
                <ul className="flex flex-col divide-y divide-border-subtle">
                  {payments.map((g) => (
                    <GiftRow key={g.id} gift={g} day={shortDay(g.given_on)}>
                      <CheckPayment gift={g} />
                    </GiftRow>
                  ))}
                </ul>
                {(waiting?.count ?? 0) > FIRST ? (
                  <Link
                    href="/giving/payments?show=waiting"
                    className="mt-2 inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
                  >
                    See all {waiting?.count}
                  </Link>
                ) : null}
              </>
            )}
          </Panel>
        ) : null}
      </div>
      {access.totals && currencies.length > 1 ? (
        <Alert tone="info" className="mt-6">
          Liberian and US dollars are always counted and reported apart. Corex never adds them
          together.
        </Alert>
      ) : null}
      <NamesNotice access={access} timezone={settings.timezone} />
    </>
  );
}
