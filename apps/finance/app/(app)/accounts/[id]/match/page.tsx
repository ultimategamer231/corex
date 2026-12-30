import { WriteLink, Writes } from "@/components/reads";
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import { FinishForm } from "@/components/bank/finish-form";
import {
  BooksList,
  FilesList,
  LeftOutList,
  MatchedList,
  OpenLines,
  ReportsList,
} from "@/components/bank/lists";
import { Press } from "@/components/bank/line-actions";
import { ConnectCard } from "@/components/bank/connect-card";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { State } from "@/components/state";
import { Tabs } from "@/components/tabs";
import { type BankState, loadState, requireAccount } from "@/lib/bank/data";
import { READERS } from "@/lib/roles";
import { getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.bank;
export const metadata: Metadata = { title: W.titleShort };

const TABS = ["open", "books", "matched", "reports", "files"] as const;
type Tab = (typeof TABS)[number];
type Query = Partial<Record<"show" | "page" | "out" | "new" | "known" | "late" | "gap", string>>;
type Props = { params: Promise<{ id: string }>; searchParams: Promise<Query> };

/** The lines of the bank beside the books (FIN-28). */
export default async function MatchPage({ params, searchParams }: Props) {
  const [{ id }, query, show, settings] = await Promise.all([
    params,
    searchParams,
    getShow(),
    getSettings(),
  ]);
  const { supabase, account } = await requireAccount(id, "bank", READERS);
  const today = todayIso(settings.timezone);
  const [state, upTo, last, sure] = await Promise.all([
    loadState(supabase, id, today),
    supabase.rpc("matched_up_to", { p_account_id: id }).then(rows) as Promise<string | null>,
    supabase
      .from("statements")
      .select("to_day, closing_minor")
      .eq("account_id", id)
      .order("to_day", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .then(rows),
    supabase
      .rpc("bank_suggestions", { p_account_id: id }, { count: "exact", head: true })
      .eq("kind", "entry")
      .eq("sure", true)
      .then((r) => r.count ?? 0),
  ]);
  const tab: Tab = TABS.find((t) => t === query.show) ?? "open";
  const here = `/accounts/${id}/match`;
  const href = (t: Tab) => (t === "open" ? here : `${here}?show=${t}`);
  const [statement] = last;
  const list = { db: supabase, account, page: pageFrom(query.page), show, path: here };
  const taken =
    query.new !== undefined ? W.done(Number(query.new) || 0, Number(query.known) || 0) : null;
  return (
    <>
      <PageHeader
        title={W.title(account.name)}
        back={{ href: `/accounts/${id}`, label: account.name }}
        description={W.about}
        sign={
          state ? (
            <State look={upTo ? "done" : "quiet"}>
              {upTo ? W.upTo(show.day(upTo)) : W.neverMatched}
            </State>
          ) : null
        }
        actions={
          <WriteLink
            href={`/accounts/${id}/upload`}
            className={buttonVariants({
              variant: state && state.open_count > 0 ? "secondary" : "accent",
            })}
          >
            {W.upload}
          </WriteLink>
        }
      />
      <div className="flex flex-col gap-5">
        {taken ? (
          <Alert tone="success">
            {[taken, Number(query.late) ? W.late(Number(query.late)) : ""]
              .filter(Boolean)
              .join(" ")}
          </Alert>
        ) : null}
        {Number(query.gap) ? (
          <Alert tone="warning">
            {W.gap(show.money(Math.abs(Number(query.gap)), account.currency))}
          </Alert>
        ) : null}
        <ConnectCard account={id} />
        {state ? (
          <>
            <Figures state={state} currency={account.currency} show={show} today={today} />
            <div>
              <Tabs
                label={W.tabsLabel}
                here={href(tab)}
                tabs={TABS.map((t) => ({
                  href: href(t),
                  label:
                    t === "open" && state.open_count > 0
                      ? `${W.tabs.open} (${show.count(state.open_count)})`
                      : W.tabs[t],
                }))}
              />
              {tab === "open" ? (
                <div className="flex flex-col gap-5">
                  {sure > 0 ? (
                    <Press
                      action="matchSure"
                      fields={{ account: id }}
                      variant="accent"
                      size="md"
                      working={W.matching}
                      className="max-w-none items-start"
                    >
                      {W.sure(sure)}
                    </Press>
                  ) : null}
                  <OpenLines {...list} />
                  <LeftOutList {...list} page={pageFrom(query.out)} upTo={upTo} />
                  <Writes>
                    <FinishForm
                      id={crypto.randomUUID()}
                      account={id}
                      currency={account.currency}
                      country={show.country}
                      open={state.open_count}
                      startOff={state.start_off}
                      day={statement && statement.to_day <= today ? statement.to_day : today}
                      balance={statement?.closing_minor ?? null}
                      today={today}
                    />
                  </Writes>
                </div>
              ) : tab === "books" ? (
                <BooksList {...list} />
              ) : tab === "matched" ? (
                <MatchedList {...list} />
              ) : tab === "reports" ? (
                <ReportsList {...list} upTo={upTo} />
              ) : (
                <FilesList {...list} />
              )}
            </div>
          </>
        ) : (
          <Card className="items-start gap-4 p-6">
            <p className="text-[17px]">{W.uploadFirst}</p>
          </Card>
        )}
      </div>
    </>
  );
}

/** What the bank says and what the books say, today. */
function Figures({
  state,
  currency,
  show,
  today,
}: {
  state: BankState;
  currency: string;
  show: Show;
  today: string;
}) {
  const off = state.books - state.bank;
  const figures = [
    [W.atBank, show.money(state.bank, currency)],
    [W.inBooks, show.money(state.books, currency)],
    [W.difference, off === 0 ? W.equal : show.money(off, currency)],
  ] as const;
  return (
    <Card className="p-4 sm:px-6 sm:py-5">
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
        {figures.map(([label, value], i) => (
          <div key={label} className="flex items-baseline justify-between gap-3 sm:block">
            <dt className="text-[15px] text-muted">
              {label}
              {i < 2 ? (
                <span className="max-sm:sr-only">{` ${W.onDay(show.shortDay(today))}`}</span>
              ) : null}
            </dt>
            <dd className="font-display text-xl font-bold sm:text-2xl">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
