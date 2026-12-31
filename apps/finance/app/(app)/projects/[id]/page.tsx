import { todayIso } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { finishProject } from "@/app/(app)/projects/actions";
import { ConfirmAction } from "@/components/action-form";
import { CARD, CardHead } from "@/components/card";
import { HoursTable } from "@/components/hours/table";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { BehindTable } from "@/components/report-behind";
import { OnePress, SideCard } from "@/components/selling/side";
import { State } from "@/components/state";
import { TableScroll } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { resultWords } from "@/lib/report-request";
import { timeText } from "@/lib/hours";
import { hoursAccess } from "@/lib/hours-access";
import { loadHours } from "@/lib/hours-data";
import { documentOf } from "@/lib/journal-entry";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { partState } from "@/lib/parts";
import { ALWAYS, loadProject, NO_FIGURES, projectFigures } from "@/lib/projects";
import { pageHref, readPage } from "@/lib/read-page";
import type { Basis } from "@/lib/report-request";
import { words } from "@/words";

const W = words.projects;
export const metadata: Metadata = { title: W.title };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; hours?: string; done?: string }>;
};
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2";

/** One job: what it earned and cost beside the plan, its entries and its hours (F17). */
export default async function ProjectPage({ params, searchParams }: Props) {
  const { supabase, member, office, only } = await requirePartPage("projects");
  const [{ id }, query, show, business, settings] = await Promise.all([
    params,
    searchParams,
    getShow(),
    getBusiness(),
    getSettings(),
  ]);
  const today = todayIso(settings.timezone);
  const project = await loadProject(supabase, id);
  if (project.kind === "shared") redirect(`/projects/shared/${id}`);
  const basis = business.report_basis as Basis;
  const main = business.main_currency;
  const access = await hoursAccess(supabase, member.roles);
  const grants = (await partState("grants")) !== "off";
  const [figures, entries, hours] = await Promise.all([
    projectFigures(supabase, [id], basis),
    readPage(pageFrom(query.page), (from, to) =>
      supabase
        .rpc(
          "entries_of_place",
          {
            p_by: "project",
            p_place: id,
            // Nothing: income and costs together.
            p_account_id: null as unknown as string,
            p_from: ALWAYS.from,
            p_to: ALWAYS.to,
            p_basis: basis,
          },
          { count: "exact" },
        )
        .order("entry_date", { ascending: false })
        .order("entry_no", { ascending: false })
        .range(from, to),
    ),
    access.state === "off" ? null : loadHours(supabase, { project: id }, pageFrom(query.hours)),
  ]);
  const f = figures.get(id) ?? NO_FIGURES;
  const { plan } = project;
  const boxes = [
    { label: W.income, value: f.income, plan: plan?.income_minor ?? null },
    { label: W.costs, value: f.cost, plan: plan?.cost_minor ?? null },
    {
      label: resultWords(business.kind).good,
      value: f.income - f.cost,
      plan:
        plan?.income_minor == null || plan.cost_minor === null
          ? null
          : plan.income_minor - plan.cost_minor,
    },
  ];
  const days = [project.starts_on, project.ends_on].map((d) => (d ? show.day(d) : null));
  const facts: [string, React.ReactNode][] = [
    [
      W.customer,
      project.contact_id ? (
        <Link className={link} href={`/counterparties/${project.contact_id}`}>
          {project.counterparties?.name}
        </Link>
      ) : null,
    ],
    [
      W.grant,
      project.grants && grants ? (
        <Link className={link} href={`/grants/${project.grants.id}`}>
          {project.grants.name}
        </Link>
      ) : null,
    ],
    [W.code, project.code],
    [W.branch, project.branches?.name],
    [W.starts, days[0]],
    [W.ends, days[1]],
    [
      W.hourPrice,
      plan?.hour_price_minor && plan.hour_currency
        ? show.money(plan.hour_price_minor, plan.hour_currency)
        : null,
    ],
    [W.note, project.note],
  ];
  const known = facts.filter(([, value]) => value !== null && value !== undefined && value !== "");
  const open = project.state === "open";
  const toBill = office && access.state === "on" && f.open > 0 && project.contact_id !== null;
  return (
    <>
      <PageHeader
        title={project.name}
        back={{ href: open ? "/projects" : "/projects?state=done", label: W.title }}
        sign={<State look={open ? "waits" : "done"}>{open ? W.states.open : W.states.done}</State>}
        actions={
          <>
            <Link
              href={`/reports/projects?place=${id}&period=own&from=${project.starts_on ?? `${today.slice(0, 4)}-01-01`}&to=${today}`}
              className={buttonVariants({ variant: "secondary" })}
            >
              {W.report}
            </Link>
            {office ? (
              <WriteLink
                href={`/projects/${id}/edit`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.edit}
              </WriteLink>
            ) : null}
            {toBill ? (
              <WriteLink
                href={`/projects/${id}/invoice`}
                className={buttonVariants({ variant: "accent" })}
              >
                {W.invoiceHours}
              </WriteLink>
            ) : null}
          </>
        }
      />
      {only ? <PartNote part="projects" /> : null}
      {query.done === "saved" ? (
        <Alert tone="success" className="mb-5">
          {W.saved}
        </Alert>
      ) : null}
      <dl
        className={cn(CARD, "mb-5 grid divide-border max-sm:divide-y sm:grid-cols-3 sm:divide-x")}
      >
        {boxes.map((b) => (
          <div key={b.label} className="min-w-0 px-4 py-4 sm:px-6">
            <dt className="text-[15px] text-muted">{b.label}</dt>
            <dd>
              <span className="block font-display text-[24px] leading-tight font-bold break-words tabular-nums">
                {show.money(b.value, main)}
              </span>
              {b.plan === null ? null : (
                <span className="mt-1 block text-sm text-muted">
                  {W.planned(show.money(b.plan, main))}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <section aria-labelledby="entries">
            <h2 id="entries" className="mb-3 text-lg font-semibold">
              {W.entries}
            </h2>
            {entries.total === 0 ? (
              <p className={cn(CARD, "px-4 py-5 text-muted sm:px-6")}>{W.entriesNone}</p>
            ) : (
              <BehindTable
                list={entries.list.map((e) => ({
                  key: e.entry_id,
                  number: e.entry_no,
                  date: e.entry_date,
                  what: e.source_kind,
                  memo: e.memo,
                  contact: e.contact,
                  amount: Number(e.amount),
                  href:
                    documentOf({ source: e.source_kind, sourceId: e.source_id }) ??
                    `/journal/${e.entry_no}`,
                }))}
                sum={Number(entries.list[0]?.total ?? 0)}
                currency={main}
                show={show}
                page={entries.page}
                total={entries.total}
                hrefFor={pageHref(`/projects/${id}`, { hours: query.hours })}
              />
            )}
          </section>
          {hours ? (
            <TableScroll
              label={W.hoursList}
              head={<CardHead id="hours" title={W.hoursList} line={hours.total === 0} />}
              foot={
                <Pages
                  label={W.hoursList}
                  page={hours.page}
                  total={hours.total}
                  hrefFor={pageHref(`/projects/${id}`, { page: query.page }, { name: "hours" })}
                />
              }
            >
              {hours.total === 0 ? (
                <p className="px-4 py-5 text-muted sm:px-6">{W.hoursNone}</p>
              ) : (
                <HoursTable list={hours.list} names={access.names} project={false} show={show} />
              )}
            </TableScroll>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          {known.length > 0 ? (
            <SideCard title={W.details}>
              <dl className="grid gap-y-2.5">
                {known.map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-4">
                    <dt className="shrink-0 text-muted">{label}</dt>
                    <dd className="min-w-0 text-right break-words whitespace-pre-line">{value}</dd>
                  </div>
                ))}
              </dl>
            </SideCard>
          ) : null}
          {hours && f.minutes + f.waiting > 0 ? (
            <SideCard title={W.hours}>
              <dl className="grid gap-y-2.5">
                {[
                  [words.hours.approvedTime, f.minutes],
                  [W.hoursOpen, f.open],
                  [W.hoursWait, f.waiting],
                ].map(([label, minutes]) => (
                  <div key={label} className="flex justify-between gap-4">
                    <dt className="text-muted">{label}</dt>
                    <dd className="font-semibold tabular-nums">{timeText(Number(minutes))}</dd>
                  </div>
                ))}
              </dl>
            </SideCard>
          ) : null}
          {office ? (
            <SideCard title={words.menu.more}>
              {open ? (
                <ConfirmAction
                  action={finishProject}
                  fields={{ id, done: "yes" }}
                  triggerLabel={W.finish}
                  triggerVariant="secondary"
                  title={W.finishAsk}
                  description={W.finishAbout}
                  confirmLabel={W.finish}
                  variant="primary"
                />
              ) : (
                <OnePress action={finishProject} fields={{ id, done: "no" }} variant="secondary">
                  {W.reopen}
                </OnePress>
              )}
            </SideCard>
          ) : null}
        </div>
      </div>
    </>
  );
}
