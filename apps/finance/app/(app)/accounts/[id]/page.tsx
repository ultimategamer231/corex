import { WriteLink, Writes } from "@/components/reads";
import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { monthToDate, periodFrom } from "@corex/product/period";
import { Input } from "@corex/ui/components/input";
import { buttonVariants } from "@corex/ui/components/button";
import { Label } from "@corex/ui/components/label";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, ConfirmAction, FormField, SubmitButton } from "@/components/action-form";
import { CountsList } from "@/components/bank/counts-list";
import { Card } from "@/components/card";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { ReportSheet } from "@/components/report-view";
import { State } from "@/components/state";
import { getShow } from "@/lib/business";
import { loadAccounts } from "@/lib/finance";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { serverSource } from "@/lib/report/source-server";
import { accountStatement } from "@/lib/reports";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";
import { renameAccount, setAccountActive } from "../actions";

const W = words.accounts;
export const metadata: Metadata = { title: W.title };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string; to?: string; page?: string; counts?: string }>;
};

/** One cash box, bank or mobile money with its statement (FIN-84). */
export default async function AccountPage({ params, searchParams }: Props) {
  const { supabase } = await requireRoles(READERS);
  const [{ id }, query, settings, show] = await Promise.all([
    params,
    searchParams,
    getSettings(),
    getShow(),
  ]);
  if (!isUuid(id)) notFound();
  const period = periodFrom(query, monthToDate(todayIso(settings.timezone)));
  const [accounts, sheet] = await Promise.all([
    loadAccounts(supabase),
    accountStatement(serverSource(supabase), id, period, show),
  ]);
  const account = accounts.find((a) => a.id === id);
  if (!account || !sheet) notFound();
  const cash = account.type === "cash";
  const asked = { id, name: account.name, active: account.active ? "false" : "true" };
  return (
    <>
      <PageHeader
        title={account.name}
        back={{ href: "/accounts", label: W.title }}
        description={`${W.kinds[account.type]}, ${show.money(account.balance_minor, account.currency)}`}
        sign={account.active ? null : <State look="quiet">{W.closed}</State>}
        actions={
          <>
            {cash ? (
              <WriteLink
                href={`/accounts/${id}/count`}
                className={buttonVariants({ variant: "accent" })}
              >
                {words.bank.count}
              </WriteLink>
            ) : (
              <Link
                href={`/accounts/${id}/match`}
                className={buttonVariants({ variant: "accent" })}
              >
                {words.bank.match}
              </Link>
            )}
            {account.active ? (
              <ConfirmAction
                action={setAccountActive}
                fields={asked}
                triggerLabel={W.close}
                triggerSize="md"
                title={W.closeAsk(account.name)}
                description={W.closeAbout}
                confirmLabel={W.close}
              />
            ) : (
              <ConfirmAction
                action={setAccountActive}
                fields={asked}
                triggerLabel={W.reopen}
                triggerSize="md"
                title={W.reopenAsk(account.name)}
                description={W.reopenAbout}
                confirmLabel={W.reopen}
                variant="primary"
              />
            )}
          </>
        }
      />
      <Filters label={W.filter}>
        <div className="flex w-44 flex-col gap-1.5">
          <Label htmlFor="from">{W.from}</Label>
          <Input id="from" name="from" type="date" defaultValue={period.from} />
        </div>
        <div className="flex w-44 flex-col gap-1.5">
          <Label htmlFor="to">{W.to}</Label>
          <Input id="to" name="to" type="date" defaultValue={period.to} />
        </div>
      </Filters>
      <ReportSheet
        sheet={sheet}
        hrefFor={pageHref(`/accounts/${id}`, period)}
        files={pageHref("/reports/account/export", { period: "own", account: id, ...period })(1)}
        page={pageFrom(query.page)}
      />
      {cash ? (
        <CountsList
          db={supabase}
          account={account}
          page={pageFrom(query.counts)}
          show={show}
          choices={{ from: query.from, to: query.to, page: query.page }}
        />
      ) : null}
      <Writes>
        <Card className="mt-6 max-w-xl p-4 sm:p-6">
          <ActionForm action={renameAccount} resetOnSuccess={false} aria-label={W.rename}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="active" value={String(account.active)} />
            <div className="flex flex-wrap items-end gap-3">
              <FormField name="name" label={W.name} required className="min-w-52 flex-1">
                <Input defaultValue={account.name} maxLength={80} />
              </FormField>
              <SubmitButton variant="secondary">{W.rename}</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      </Writes>
    </>
  );
}
