import { WriteLink } from "@/components/reads";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardHead } from "@/components/card";
import { MonthEndRates } from "@/components/money/month-end";
import { StaffMoney } from "@/components/money/staff-money";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { type BankWork, loadBankWork } from "@/lib/bank/data";
import { getBusiness, getShow } from "@/lib/business";
import { loadAccounts, loadStaffMoney } from "@/lib/finance";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.accounts;
export const metadata: Metadata = { title: W.title };

type Props = { searchParams: Promise<{ page?: string; staff?: string; done?: string }> };

export default async function AccountsPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(READERS);
  const [params, business, show, accounts, staff, months, work] = await Promise.all([
    searchParams,
    getBusiness(),
    getShow(),
    loadAccounts(supabase),
    loadStaffMoney(supabase),
    supabase.rpc("months_to_value").then(rows),
    loadBankWork(),
  ]);
  const main = business.main_currency;
  const page = pageFrom(params.page);
  const foreign = accounts.some((a) => a.currency !== main);
  const [oldest] = months;
  const checked = new Map(work.map((w) => [w.account_id, w]));
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        actions={
          <>
            <WriteLink href="/accounts/rules" className={buttonVariants({ variant: "secondary" })}>
              {words.bank.rules}
            </WriteLink>
            <WriteLink href="/accounts/new" className={buttonVariants({ variant: "accent" })}>
              {W.add}
            </WriteLink>
          </>
        }
      />
      <div className="flex flex-col gap-6">
        {params.done === "added" ? <Alert tone="success">{words.contacts.added}</Alert> : null}
        {oldest ? (
          <MonthEndRates
            month={oldest.month}
            currencies={oldest.currencies}
            after={months.length - 1}
            main={main}
          />
        ) : null}
        {accounts.length === 0 ? (
          <Card className="p-6">
            <h2 className="font-display text-[19px] font-bold">{W.none}</h2>
            <p className="mt-1 text-muted">{W.noneAbout}</p>
          </Card>
        ) : (
          <TableScroll
            label={W.title}
            foot={
              <Pages
                label={W.title}
                page={page}
                total={accounts.length}
                hrefFor={pageHref("/accounts", { staff: params.staff })}
              />
            }
          >
            <Table>
              <thead>
                <tr>
                  <Th>{W.account}</Th>
                  <Th className="@max-xl:hidden">{W.kind}</Th>
                  <Th className="@max-4xl:hidden">{words.bank.state}</Th>
                  <Th numeric className="@max-xl:pr-4">
                    {W.balance}
                  </Th>
                  {foreign ? (
                    <Th numeric className="@max-xl:hidden">
                      {W.inMain(main)}
                    </Th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {pageOf(accounts, page).map((a) => (
                  <tr key={a.id}>
                    <Td className="py-1">
                      <Link
                        href={`/accounts/${a.id}`}
                        className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline"
                      >
                        {a.name}
                      </Link>
                      {a.active ? null : (
                        <State look="quiet" className="ml-2">
                          {W.closed}
                        </State>
                      )}
                    </Td>
                    <Td className="@max-xl:hidden">{W.kinds[a.type]}</Td>
                    <Td className="@max-4xl:hidden">
                      <Checked work={checked.get(a.id)} show={show} />
                    </Td>
                    <Td numeric className="whitespace-nowrap @max-xl:pr-4">
                      {show.money(a.balance_minor, a.currency)}
                    </Td>
                    {foreign ? (
                      <Td numeric className="whitespace-nowrap text-muted @max-xl:hidden">
                        {show.money(a.base_minor, main)}
                      </Td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <Td>{W.total}</Td>
                  <Td className="@max-xl:hidden" />
                  <Td className="@max-4xl:hidden" />
                  {foreign ? <Td className="@max-xl:hidden" /> : null}
                  <Td numeric className="whitespace-nowrap">
                    {show.money(
                      accounts.reduce((sum, a) => sum + (a.base_minor ?? 0), 0),
                      main,
                    )}
                  </Td>
                </tr>
              </tfoot>
            </Table>
          </TableScroll>
        )}
        <Card aria-labelledby="staff-money">
          <CardHead id="staff-money" title={W.staff} line>
            <WriteLink
              href="/transactions/new?type=give"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              {W.give}
            </WriteLink>
            <p className="w-full text-[15px] text-muted">{W.staffAbout}</p>
          </CardHead>
          <StaffMoney
            rows={staff.filter((s) => s.balance !== 0)}
            page={pageFrom(params.staff)}
            hrefFor={pageHref("/accounts", { page: params.page }, { name: "staff" })}
            office
          />
        </Card>
      </div>
    </>
  );
}

/** How far the account was compared with the bank, or when its cash was counted. */
function Checked({ work, show }: { work: BankWork | undefined; show: Show }) {
  const B = words.bank;
  if (!work) return null;
  if (work.open_lines > 0)
    return (
      <Link
        href={`/accounts/${work.account_id}/match`}
        className="inline-flex min-h-11 items-center rounded-[7px]"
      >
        <State look="waits">{B.toDo(work.open_lines)}</State>
      </Link>
    );
  const day = work.type === "cash" ? work.last_count : work.up_to;
  if (!day)
    return (
      <span className="text-muted">{work.type === "cash" ? B.neverCounted : B.neverMatched}</span>
    );
  return <State look="done">{(work.type === "cash" ? B.countedOn : B.upTo)(show.day(day))}</State>;
}
