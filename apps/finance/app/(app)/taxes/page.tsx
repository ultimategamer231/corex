import { WriteLink } from "@/components/reads";
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardHead } from "@/components/card";
import { TaxTabs } from "@/components/kept/tabs";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { TaxEntries } from "@/components/taxes/entries";
import { TaxFigures } from "@/components/taxes/figures";
import { FileReturn } from "@/components/taxes/file-form";
import { getBusiness, getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import type { FinanceDb } from "@/lib/supabase";
import {
  loadOpenFigures,
  loadTaxSetup,
  loadTaxWork,
  periodName,
  returnState,
  type TaxSetup,
  type TaxWork,
} from "@/lib/taxes";
import { words } from "@/words";

const W = words.taxes;
export const metadata: Metadata = { title: W.title };

const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

type Props = { searchParams: Promise<{ page?: string; at?: string; entries?: string }> };

/** The tax of the business: the next return, and those that were handed in. */
export default async function TaxesPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(READERS);
  const [params, setup, work] = await Promise.all([
    searchParams,
    loadTaxSetup(supabase),
    loadTaxWork(supabase),
  ]);
  return (
    <>
      <PageHeader
        title={words.kept.tabs}
        description={W.about}
        actions={
          <WriteLink href="/settings/taxes" className={buttonVariants({ variant: "secondary" })}>
            {W.settings}
          </WriteLink>
        }
      />
      <TaxTabs here="/taxes" />
      {setup && work ? (
        <div className="flex flex-col gap-7">
          <NextReturn db={supabase} setup={setup} work={work} />
          {work.changes > 0 ? <Changes db={supabase} /> : null}
          <Returns db={supabase} page={pageFrom(params.page)} at={openedAt(params.at)} />
          <TaxEntries
            db={supabase}
            of={{ to: work.to, firstDay: setup.first_day }}
            page={pageFrom(params.entries)}
            hrefFor={pageHref("/taxes", { page: params.page }, { name: "entries" })}
          />
        </div>
      ) : (
        <NothingYet title={W.setUp} about={W.setUpAbout}>
          <WriteLink href="/settings/taxes" className={buttonVariants({ variant: "accent" })}>
            {W.setUp}
          </WriteLink>
        </NothingYet>
      )}
    </>
  );
}

async function NextReturn({ db, setup, work }: { db: FinanceDb; setup: TaxSetup; work: TaxWork }) {
  const [show, business, settings, figures, before] = await Promise.all([
    getShow(),
    getBusiness(),
    getSettings(),
    loadOpenFigures(db, work.to),
    db
      .from("tax_returns")
      .select("left_base")
      .eq("status", "filed")
      .eq("left_over", "carry")
      .is("used_in", null)
      .gt("left_minor", 0)
      .limit(500)
      .then(rows),
  ]);
  const main = business.main_currency;
  const today = todayIso(settings.timezone);
  const late = work.over && work.due !== null && work.due < today;
  const S = W.state;
  return (
    <Card aria-labelledby="next" className="overflow-hidden">
      <CardHead id="next" title={periodName(work.from, work.to, show)} line>
        <State look={late ? "wrong" : work.over ? "waits" : "quiet"}>
          {late ? S.late : work.over ? S.ready : S.running}
        </State>
      </CardHead>
      <TaxFigures
        figures={figures}
        currency={main}
        brought={before.reduce((sum, r) => sum + r.left_base, 0)}
      />
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-border bg-surface px-4 py-3 sm:px-6">
        <p className="max-w-xl text-[15px] text-ink-soft">
          {[
            work.over ? null : S.over(show.day(work.to)),
            work.due ? S.due(show.day(work.due)) : null,
            setup.currency === main ? null : W.other(setup.currency),
          ]
            .filter(Boolean)
            .map((text) => (
              <span key={text} className="block">
                {text}
              </span>
            ))}
        </p>
        {work.over ? (
          <FileReturn
            period={periodName(work.from, work.to, show)}
            to={work.to}
            figures={figures}
            setup={setup}
            main={main}
            today={today}
          />
        ) : null}
      </div>
    </Card>
  );
}

/** Periods in which something was booked after their return (FIN-26). */
async function Changes({ db }: { db: FinanceDb }) {
  const [show, { main_currency: main }, changed] = await Promise.all([
    getShow(),
    getBusiness(),
    db.from("tax_changes").select("id, entries, tax_minor").limit(100).then(rows),
  ]);
  const returns = rows(
    await db
      .from("tax_returns")
      .select("id, from_date, to_date")
      .in(
        "id",
        changed.flatMap((c) => c.id ?? []),
      )
      .order("from_date", { ascending: false }),
  );
  return (
    <section
      aria-labelledby="changes"
      className="border-wait-edge rounded-xl border bg-warning-subtle p-4 sm:px-6"
    >
      <h2 id="changes" className="font-display text-[19px] font-bold">
        {W.changes}
      </h2>
      <p className="mt-0.5 max-w-[720px]">{W.changesAbout}</p>
      <ul className="mt-2 divide-y divide-border">
        {returns.map((r) => {
          const change = changed.find((c) => c.id === r.id);
          return (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
              <Link href={`/taxes/${r.id}`} className={link}>
                {periodName(r.from_date, r.to_date, show)}
              </Link>
              <span className="tabular-nums">
                {W.changeOf(
                  show.count(change?.entries ?? 0),
                  show.money(change?.tax_minor ?? 0, main),
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

async function Returns({ db, page: asked, at }: { db: FinanceDb; page: number; at: string }) {
  const [show, { list, total, page }] = await Promise.all([
    getShow(),
    readPage(asked, (from, to) =>
      db
        .from("tax_returns")
        .select(
          "id, kind, from_date, to_date, status, currency, due_minor, left_minor, settled_minor, left_over, used_in, filed_on",
          { count: "exact" },
        )
        .lte("created_at", at)
        .order("from_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);
  return (
    <section aria-labelledby="returns">
      <h2 id="returns" className="mb-3 font-display text-[19px] font-bold">
        {W.returns}
      </h2>
      {list.length === 0 ? (
        <p className="text-muted">{W.returnsNone}</p>
      ) : (
        <TableScroll
          label={W.returns}
          foot={
            <Pages
              label={W.returns}
              page={page}
              total={total}
              hrefFor={pageHref("/taxes", {}, { at })}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.returnOf}</Th>
                <Th className="@max-2xl:hidden">{W.handedIn}</Th>
                <Th numeric>{W.result}</Th>
                <Th className="@max-xl:hidden">{W.stateColumn}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => {
                const state = returnState(r);
                return (
                  <tr key={r.id}>
                    <Td className="py-1.5">
                      <Link href={`/taxes/${r.id}`} className={link}>
                        {periodName(r.from_date, r.to_date, show)}
                      </Link>
                      {r.kind === "correction" ? (
                        <span className="block text-sm text-muted">{W.correction}</span>
                      ) : null}
                      <span className="block pb-1.5 @xl:hidden">
                        <State look={state.look}>{state.label}</State>
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap @max-2xl:hidden">{show.day(r.filed_on)}</Td>
                    <Td numeric>
                      {show.money(r.due_minor || r.left_minor, r.currency)}
                      <span className="block text-sm text-muted">
                        {r.due_minor > 0 ? W.toPay : r.left_minor > 0 ? W.over : null}
                      </span>
                    </Td>
                    <Td className="@max-xl:hidden">
                      <State look={state.look}>{state.label}</State>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </section>
  );
}
