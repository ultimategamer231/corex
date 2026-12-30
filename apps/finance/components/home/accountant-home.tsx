import { WriteLink } from "@/components/reads";
import { rows, selectAll } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { Plus } from "lucide-react";
import { CardHead, Card, MoreLink } from "@/components/card";
import { JournalTable } from "@/components/journal-table";
import { PageHeader } from "@/components/page-head";
import { TableScroll } from "@/components/table";
import { type Business, getShow } from "@/lib/business";
import { loadWaitingWork } from "@/lib/home";
import { journalPage } from "@/lib/journal";
import { hasAnyRole, isReader, OWNER } from "@/lib/roles";
import type { Session } from "@/lib/session";
import { words } from "@/words";
import { ReaderStart } from "./reader-start";
import { Todo } from "./todo";

const W = words.books;

export async function AccountantHomePage({
  session,
  business,
  today,
}: {
  session: Session;
  business: Business;
  today: string;
}) {
  const { supabase, member } = session;
  const currency = business.main_currency;
  const month = today.slice(0, 7);
  const [show, work, latest, inMonth, totals, closed] = await Promise.all([
    getShow(),
    loadWaitingWork(),
    journalPage(supabase, { page: 1 }),
    supabase
      .from("journal_entries")
      .select("id", { count: "exact", head: true })
      .gte("entry_date", `${month}-01`)
      .lte("entry_date", today)
      .then(({ count, error }) => {
        if (error) throw new Error(error.message);
        return count ?? 0;
      }),
    selectAll((from, to) =>
      supabase
        // A null start is allowed: from the first day of the books.
        .rpc("account_totals", { p_from: null as unknown as string, p_to: today })
        .order("account_id")
        .range(from, to),
    ),
    supabase
      .from("months")
      .select("month")
      .eq("state", "closed")
      .order("month", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(rows),
  ]);

  // The trial balance: what each account has left, on its side.
  let [debit, credit] = [0, 0];
  for (const t of totals) {
    const left = Number(t.debit_minor) - Number(t.credit_minor);
    if (left > 0) debit += left;
    else credit -= left;
  }
  const figures = [
    {
      label: W.balance,
      value: debit === credit ? W.balanceEqual : W.balanceOff,
      about:
        debit === credit
          ? W.balanceSides(show.money(debit, currency))
          : W.balanceOffBy(show.money(Math.abs(debit - credit), currency)),
      wrong: debit !== credit,
    },
    { label: W.entries, value: show.count(inMonth), about: W.entriesIn(show.month(`${month}-01`)) },
    { label: W.drafts, value: show.count(work.drafts + work.bill_drafts), about: W.draftsAbout },
    { label: W.payrolls, value: show.count(work.payrolls.length), about: W.payrollsAbout },
  ];
  return (
    <>
      <PageHeader
        title={W.title}
        description={`${show.longDay(today)}. ${closed ? W.closedTo(show.month(closed.month)) : W.allOpen}`}
        actions={
          <WriteLink href="/transactions/new" className={buttonVariants({ variant: "accent" })}>
            <Plus className="size-[18px]" aria-hidden="true" />
            {W.newEntry}
          </WriteLink>
        }
      />
      <div className="grid items-start gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
          <Card aria-label={W.title}>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border lg:grid-cols-4">
              {figures.map((f) => (
                <div key={f.label} className="flex flex-col bg-background p-4 sm:px-6 sm:py-5">
                  <dt className="text-[15px] text-muted">{f.label}</dt>
                  <dd className="flex flex-col">
                    <span
                      className={`font-display text-[26px] leading-tight font-bold sm:text-[30px] ${f.wrong ? "text-danger" : ""}`}
                    >
                      {f.value}
                    </span>
                    <span className="text-[15px] text-muted">{f.about}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
          <TableScroll
            label={W.latest}
            head={
              <CardHead id="latest-title" title={W.latest}>
                <MoreLink href="/journal">{W.whole}</MoreLink>
              </CardHead>
            }
          >
            {latest.entries.length === 0 ? (
              <p className="px-4 pb-5 text-muted sm:px-6">{W.journalNone}</p>
            ) : (
              <JournalTable entries={latest.entries.slice(0, 8)} currency={currency} show={show} />
            )}
          </TableScroll>
        </div>
        {isReader(member.roles) ? (
          <ReaderStart session={session} show={show} />
        ) : (
          <Todo
            title={W.todo}
            work={work}
            owner={hasAnyRole(member.roles, OWNER)}
            head={member.roles.includes("owner")}
            currency={currency}
            show={show}
            today={today}
          />
        )}
      </div>
    </>
  );
}
