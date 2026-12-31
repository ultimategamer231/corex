import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmAction, FormField } from "@/components/action-form";
import { CARD, CardHead, MoreLink } from "@/components/card";
import { BackForm } from "@/components/grants/back-form";
import { RestFields } from "@/components/grants/rest-fields";
import { RateField } from "@/components/money/rate-field";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { OnePress, SideCard } from "@/components/selling/side";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { loadCategories } from "@/lib/finance";
import {
  costNames,
  donorLines,
  EVER,
  grantFigures,
  grantSign,
  loadGrant,
  NO_MONEY,
  rateText,
} from "@/lib/grants";
import { documentOf } from "@/lib/journal-entry";
import { loadPlaces } from "@/lib/money-forms";
import { getSettings } from "@/lib/org";
import { PAGE_ROWS, pageFrom } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { rateQuestion } from "@/lib/rates";
import { pageHref, readPage } from "@/lib/read-page";
import { OWNER_ONLY } from "@/lib/roles";
import { memberHas } from "@/lib/session";
import { words } from "@/words";
import { finishGrant, giveBack, reopenGrant, reportedGrant, saveGrantRate } from "../actions";

const W = words.grants;
export const metadata: Metadata = { title: W.title };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; came?: string; done?: string }>;
};
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2";

/** One grant: budget, spent and left for each line, its costs and what came (FIN-60). */
export default async function GrantPage({ params, searchParams }: Props) {
  const { supabase, office, only, member } = await requirePartPage("grants");
  const [{ id }, query, show, settings, { main_currency: main }] = await Promise.all([
    params,
    searchParams,
    getShow(),
    getSettings(),
    getBusiness(),
  ]);
  const grant = await loadGrant(supabase, id);
  const today = todayIso(settings.timezone);
  const owner = office && memberHas(member, OWNER_ONLY);
  const [figures, budget, came, costs, categories] = await Promise.all([
    grantFigures(supabase, [id]),
    donorLines(supabase, id, { from: EVER, to: today }),
    readPage(pageFrom(query.came), (from, to) =>
      supabase
        .rpc("grant_receipts", { p_id: id, p_from: EVER, p_to: "9999-12-31" }, { count: "exact" })
        .order("entry_date", { ascending: false })
        .order("entry_id")
        .range(from, to),
    ),
    readCosts(pageFrom(query.page)),
    loadCategories(supabase),
  ]);
  async function readCosts(page: number): Promise<{
    list: Awaited<ReturnType<typeof load>>;
    page: number;
    total: number;
  }> {
    const load = () =>
      supabase
        .rpc("grant_entries", {
          p_id: id,
          p_from: EVER,
          p_to: "9999-12-31",
          p_skip: (page - 1) * PAGE_ROWS,
          p_limit: PAGE_ROWS,
        })
        .then(rows);
    const list = await load();
    if (list.length === 0 && page > 1) return readCosts(1);
    return { list, page, total: Number(list[0]?.total ?? 0) };
  }
  const f = figures.get(id) ?? NO_MONEY;
  const money = (minor: number) => show.money(minor, grant.currency);
  const agreed = grant.amount_minor;
  const open = grant.state === "open";
  const sign = grantSign(grant, today);
  const left = (agreed ?? f.came) - f.spent;
  const percent = (part: number, of: number) =>
    of > 0 ? `${show.figure(Math.round((part / of) * 100))}%` : null;
  const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000 + 1;
  const time =
    open && grant.starts_on && grant.ends_on && today >= grant.starts_on
      ? percent(
          Math.min(days(grant.starts_on, today), days(grant.starts_on, grant.ends_on)),
          days(grant.starts_on, grant.ends_on),
        )
      : null;
  const used = agreed === null ? null : percent(f.spent, agreed);
  const boxes = [
    {
      label: W.received,
      value: money(f.came),
      under: agreed !== null && agreed > f.came ? W.open(money(agreed - f.came)) : null,
    },
    { label: W.spent, value: money(f.spent), under: used ? W.ofBudget(used) : null },
    {
      label: left < 0 ? W.overspent : agreed === null ? W.leftGift : W.left,
      value: money(Math.abs(left)),
      under: time ? W.ofTime(time) : null,
      wrong: left < 0,
    },
  ];
  const notSpent = f.came - f.spent;
  const facts: [string, React.ReactNode][] = [
    [
      W.donor,
      grant.contact_id ? (
        <Link className={link} href={`/counterparties/${grant.contact_id}`}>
          {grant.counterparties?.name}
        </Link>
      ) : null,
    ],
    [W.code, grant.code],
    [W.agreed, agreed === null ? null : money(agreed)],
    [W.starts, grant.starts_on && show.day(grant.starts_on)],
    [W.ends, grant.ends_on && show.day(grant.ends_on)],
    [W.report, grant.report_on && show.day(grant.report_on)],
    [W.here, open ? show.money(f.here_base, main) : null],
    [W.account, grant.accounts?.name],
    [W.counts, W.countsBy[grant.counts as keyof typeof W.countsBy]],
    [W.purpose, grant.purpose],
  ];
  const [project] = grant.projects;
  const names = costNames(categories);
  const lines = new Map(budget.map((l) => [l.line_no, l.name]));
  const hasBudget = grant.grant_lines.length > 0;
  const { divides } = rateQuestion(main, grant.currency);
  const DONE: Record<string, string> = { saved: W.saved };
  return (
    <>
      <PageHeader
        title={grant.name}
        back={{ href: open ? "/grants" : "/grants?state=done", label: W.title }}
        sign={<State look={sign.look}>{sign.label}</State>}
        actions={
          <>
            <Link
              href={`/grants/${id}/report`}
              className={buttonVariants({ variant: open ? "accent" : "primary" })}
            >
              {W.donorReport}
            </Link>
            {office && open ? (
              <WriteLink
                href={`/grants/${id}/edit`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.edit}
              </WriteLink>
            ) : null}
          </>
        }
      />
      {only ? <PartNote part="grants" /> : null}
      {query.done && DONE[query.done] ? (
        <Alert tone="success" className="mb-5">
          {DONE[query.done]}
        </Alert>
      ) : null}
      {grant.ended_on ? (
        <Alert tone="info" className="mb-5">
          {grant.reason
            ? W.finishedBecause(show.day(grant.ended_on), grant.reason)
            : W.finishedOn(show.day(grant.ended_on))}
        </Alert>
      ) : null}
      {office && open && f.other_base > 0 ? (
        <Alert tone="info" className="mb-5">
          {W.otherIncome(show.money(f.other_base, main), grant.chart_accounts?.name ?? "")}
        </Alert>
      ) : null}
      <dl
        className={cn(CARD, "mb-5 grid divide-border max-sm:divide-y sm:grid-cols-3 sm:divide-x")}
      >
        {boxes.map((b) => (
          <div key={b.label} className="min-w-0 px-4 py-4 sm:px-6">
            <dt className={cn("text-[15px]", b.wrong ? "font-medium text-danger" : "text-muted")}>
              {b.label}
            </dt>
            <dd>
              <span className="block font-display text-[24px] leading-tight font-bold break-words tabular-nums">
                {b.value}
              </span>
              {b.under ? <span className="mt-1 block text-sm text-muted">{b.under}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {hasBudget ? (
            <TableScroll
              label={W.budget}
              head={<CardHead id="budget" title={`${W.budget}, ${grant.currency}`} />}
            >
              <Table>
                <thead>
                  <tr>
                    <Th>{W.budgetLine}</Th>
                    <Th numeric className="@max-lg:hidden">
                      {W.budget}
                    </Th>
                    <Th numeric>{W.spent}</Th>
                    <Th numeric>{W.left}</Th>
                  </tr>
                </thead>
                <tbody>
                  {budget.map((l) => {
                    const rest = l.budget - l.spent;
                    return (
                      <tr key={l.line_no}>
                        <Td>{l.name}</Td>
                        <Td numeric className="@max-lg:hidden">
                          {show.amount(l.budget, grant.currency)}
                        </Td>
                        <Td numeric>{show.amount(l.spent, grant.currency)}</Td>
                        <Td
                          numeric
                          className={rest < 0 ? "font-semibold text-danger" : "font-semibold"}
                        >
                          {show.amount(rest, grant.currency)}
                          {rest < 0 ? (
                            <span className="block text-sm font-normal">{W.overspent}</span>
                          ) : null}
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </TableScroll>
          ) : null}
          <TableScroll
            label={W.costs}
            head={
              <CardHead id="costs" title={W.costs} line={costs.total === 0}>
                {costs.total > 0 ? (
                  <MoreLink href={`/grants/${id}/report/costs`}>{W.costList}</MoreLink>
                ) : null}
              </CardHead>
            }
            foot={
              <Pages
                label={W.costs}
                page={costs.page}
                total={costs.total}
                hrefFor={pageHref(`/grants/${id}`, { came: query.came })}
              />
            }
          >
            {costs.total === 0 ? (
              <p className="px-4 py-5 text-muted sm:px-6">{W.costsNone}</p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>{W.when}</Th>
                    <Th>{W.what}</Th>
                    {hasBudget ? <Th className="@max-3xl:hidden">{W.budgetLine}</Th> : null}
                    <Th className="@max-2xl:hidden">{W.photos}</Th>
                    <Th numeric>{W.spent}</Th>
                  </tr>
                </thead>
                <tbody>
                  {costs.list.map((c, i) => (
                    <tr key={`${c.entry_id}${i}`}>
                      <Td className="whitespace-nowrap">{show.day(c.entry_date)}</Td>
                      <Td className="py-0">
                        <Link
                          className={link}
                          href={
                            documentOf({ source: c.source_kind, sourceId: c.source_id }) ??
                            `/journal/${c.entry_no}`
                          }
                        >
                          {names(c)}
                        </Link>
                      </Td>
                      {hasBudget ? (
                        <Td className="@max-3xl:hidden">{lines.get(c.line_no) ?? W.notInBudget}</Td>
                      ) : null}
                      <Td className="@max-2xl:hidden">
                        {c.files > 0 ? show.count(c.files) : W.noPhoto}
                      </Td>
                      <Td numeric>{show.amount(c.donor, grant.currency)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </TableScroll>
          <TableScroll
            label={W.receipts}
            head={
              <CardHead id="came" title={W.receipts} line={came.total === 0}>
                {office && open && project ? (
                  <WriteLink
                    href={`/transactions/new?type=income&project=${project.id}&category=${grant.income_account_id}`}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    {W.getMoney}
                  </WriteLink>
                ) : null}
              </CardHead>
            }
            foot={
              <Pages
                label={W.receipts}
                page={came.page}
                total={came.total}
                hrefFor={pageHref(`/grants/${id}`, { page: query.page }, { name: "came" })}
              />
            }
          >
            {came.total === 0 ? (
              <p className="px-4 py-5 text-muted sm:px-6">{W.receiptsNone}</p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>{W.when}</Th>
                    <Th>{W.what}</Th>
                    <Th numeric>{W.received}</Th>
                  </tr>
                </thead>
                <tbody>
                  {came.list.map((c, i) => {
                    const href = documentOf({ source: c.source_kind, sourceId: c.source_id });
                    const name = c.memo || W.received;
                    return (
                      <tr key={`${c.entry_id}${i}`}>
                        <Td className="whitespace-nowrap">{show.day(c.entry_date)}</Td>
                        <Td className={href ? "py-0" : undefined}>
                          {href ? (
                            <Link className={link} href={href}>
                              {name}
                            </Link>
                          ) : (
                            name
                          )}
                        </Td>
                        <Td numeric>{show.amount(c.donor, grant.currency)}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </TableScroll>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <SideCard title={W.details}>
            <dl className="grid gap-y-2.5">
              {facts
                .filter(([, value]) => Boolean(value))
                .map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-4">
                    <dt className="shrink-0 text-muted">{label}</dt>
                    <dd className="min-w-0 text-right break-words whitespace-pre-line">{value}</dd>
                  </div>
                ))}
            </dl>
          </SideCard>
          <SideCard title={W.ownProjects}>
            <ul className="-my-1.5">
              {grant.projects.map((p) => (
                <li key={p.id}>
                  <Link className={link} href={`/projects/${p.id}`}>
                    {p.name}
                  </Link>
                </li>
              ))}
            </ul>
          </SideCard>
          {grant.currency === main ? null : (
            <SideCard title={W.rates}>
              <ul className="mb-3 grid gap-1.5">
                {grant.grant_rates.toReversed().map((r) => (
                  <li key={r.valid_from}>
                    {W.rateLine(rateText(r, grant.currency, main), show.day(r.valid_from))}
                  </li>
                ))}
              </ul>
              {office && open ? (
                <DialogForm
                  action={saveGrantRate}
                  button={W.newRate}
                  title={W.newRate}
                  about={W.newRateAbout}
                  small
                >
                  <input type="hidden" name="id" value={id} />
                  <input type="hidden" name="rate_divides" value={String(divides)} />
                  <RateField
                    name="rate"
                    label={divides ? W.rate(main, grant.currency) : W.rate(grant.currency, main)}
                    hint={W.rateHint}
                    currency={grant.currency}
                    divides={divides}
                    required
                  />
                  <FormField name="from" label={W.rateFrom} required>
                    <Input type="date" defaultValue={today} />
                  </FormField>
                </DialogForm>
              ) : null}
            </SideCard>
          )}
          {office ? (
            <SideCard title={words.menu.more}>
              <div className="flex flex-col items-start gap-2.5">
                {grant.report_on ? (
                  <DialogForm
                    action={reportedGrant}
                    button={W.reported}
                    title={W.reported}
                    about={W.reportedAbout}
                  >
                    <input type="hidden" name="id" value={id} />
                    <FormField name="next" label={W.report}>
                      <Input type="date" min={today} />
                    </FormField>
                  </DialogForm>
                ) : null}
                {open && owner && notSpent > 0 ? (
                  <DialogForm
                    action={giveBack}
                    button={W.back}
                    title={W.backAsk}
                    about={W.backAbout(money(notSpent))}
                    save={W.back}
                  >
                    <BackForm
                      id={crypto.randomUUID()}
                      grant={id}
                      places={await loadPlaces(supabase, false)}
                      usual={grant.account_id}
                      main={main}
                      today={today}
                    />
                  </DialogForm>
                ) : null}
                {!open && grant.rest && !owner ? (
                  <p className="text-muted">{W.reopenOwner}</p>
                ) : !open ? (
                  <OnePress action={reopenGrant} fields={{ id }} variant="secondary">
                    {W.reopen}
                  </OnePress>
                ) : notSpent === 0 ? (
                  <ConfirmAction
                    action={finishGrant}
                    fields={{ id }}
                    triggerLabel={W.finish}
                    triggerSize="md"
                    title={W.finishAsk}
                    description={W.finishAbout}
                    confirmLabel={W.finish}
                    variant="primary"
                  />
                ) : owner ? (
                  <DialogForm
                    action={finishGrant}
                    button={W.finish}
                    title={W.finishAsk}
                    about={W.finishAbout}
                    save={W.finish}
                  >
                    <input type="hidden" name="id" value={id} />
                    <RestFields
                      value={notSpent > 0 ? "keep" : "waive"}
                      label={
                        notSpent > 0 ? W.restKeep(money(notSpent)) : W.restWaive(money(-notSpent))
                      }
                    />
                    <FormField name="reason" label={W.why} required>
                      <Textarea maxLength={500} rows={2} />
                    </FormField>
                  </DialogForm>
                ) : (
                  <p className="text-sm text-muted">{W.restOwner}</p>
                )}
              </div>
            </SideCard>
          ) : null}
        </div>
      </div>
    </>
  );
}
