import { todayIso } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Filters } from "@/components/filters";
import { CARD } from "@/components/card";
import { PeopleHours } from "@/components/hours/people";
import { HoursTable } from "@/components/hours/table";
import { HoursTabs } from "@/components/hours/tabs";
import { WaitingTable } from "@/components/hours/waiting";
import { options } from "@/components/money/options";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { NothingYet } from "@/components/selling/list";
import { TableScroll } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { hoursAccess } from "@/lib/hours-access";
import { loadHours } from "@/lib/hours-data";
import { type HoursQuery, monthsBack, readHoursQuery } from "@/lib/hours-view";
import { loadLabels } from "@/lib/labels";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { getSession } from "@/lib/session";
import { words } from "@/words";

const W = words.hours;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<HoursQuery> };

/** Who worked when: staff see their own, the office everybody's (FIN-104). */
export default async function HoursPage({ searchParams }: Props) {
  const { supabase, member } = await getSession();
  const access = await hoursAccess(supabase, member.roles);
  if (access.state === "off") notFound();
  const [query, show, settings, business] = await Promise.all([
    searchParams,
    getShow(),
    getSettings(),
    getBusiness(),
  ]);
  const today = todayIso(settings.timezone);
  const { tab, month, filter, choices } = readHoursQuery(query, access.all, today);
  const labels = await loadLabels(supabase, [filter.project ?? null]);
  const done =
    query.done === "saved"
      ? access.office
        ? W.saved
        : W.savedWaiting
      : query.done === "removed"
        ? W.removed
        : null;
  const add = access.writes ? (
    <Link href="/hours/new" className={buttonVariants({ variant: "accent" })}>
      {W.add}
    </Link>
  ) : null;
  const file = new URLSearchParams(
    Object.entries(choices).filter((c): c is [string, string] => c[1] !== undefined),
  );
  const filters = (
    <Filters label={W.filters} key={tab}>
      {choices.show ? <input type="hidden" name="show" value={choices.show} /> : null}
      <div className="flex w-44 flex-col gap-1.5">
        <Label htmlFor="month">{W.month}</Label>
        <Select id="month" name="month" defaultValue={month ?? ""}>
          {tab === "people" ? null : <option value="">{W.allMonths}</option>}
          {monthsBack(today, month).map((m) => (
            <option key={m} value={m}>
              {show.month(`${m}-01`)}
            </option>
          ))}
        </Select>
      </div>
      {tab === "people" ? null : (
        <>
          {access.all ? (
            <div className="flex w-52 flex-col gap-1.5">
              <Label htmlFor="employee">{W.person}</Label>
              <Select id="employee" name="employee" defaultValue={filter.employee ?? ""}>
                <option value="">{W.allPeople}</option>
                {options([...access.names].map(([id, name]) => ({ id, name })))}
              </Select>
            </div>
          ) : null}
          {labels.projects.length > 0 ? (
            <div className="flex w-52 flex-col gap-1.5">
              <Label htmlFor="project">{W.project}</Label>
              <Select id="project" name="project" defaultValue={filter.project ?? ""}>
                <option value="">{W.allProjects}</option>
                {options(labels.projects)}
              </Select>
            </div>
          ) : null}
          {tab === "all" ? (
            <div className="flex w-40 flex-col gap-1.5">
              <Label htmlFor="state">{W.state}</Label>
              <Select id="state" name="state" defaultValue={filter.state ?? ""}>
                <option value="">{W.allStates}</option>
                {Object.entries(W.states).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
        </>
      )}
    </Filters>
  );
  const { list, page, total } =
    tab === "people"
      ? { list: [], page: 1, total: 0 }
      : await loadHours(supabase, filter, pageFrom(query.page));
  const asked = Boolean(filter.period ?? filter.employee ?? filter.project ?? query.state);
  const foot = (
    <Pages label={W.title} page={page} total={total} hrefFor={pageHref("/hours", choices)} />
  );
  const owner = member.roles.includes("owner");
  const rowsHere =
    total === 0 ? (
      tab === "waiting" || asked ? (
        <p className={`${CARD} px-4 py-5 text-muted sm:px-6`}>
          {tab === "waiting" ? W.noneWaiting : W.none}
        </p>
      ) : (
        <NothingYet title={W.none} about={W.noneAbout}>
          {add}
        </NothingYet>
      )
    ) : tab === "waiting" && access.office ? (
      <WaitingTable
        // Another page or other choices: nothing is chosen.
        key={list.map((h) => h.id).join()}
        country={business.country}
        foot={foot}
        list={list.map((h) => ({
          id: h.id,
          day: h.worked_on,
          who: access.names.get(h.employee_id) ?? "",
          project: h.projects?.name ?? "",
          note: h.note ?? "",
          minutes: h.minutes,
          may: owner || h.employee_id !== access.me,
        }))}
      />
    ) : (
      <TableScroll label={W.title} foot={foot}>
        <HoursTable list={list} names={access.all ? access.names : undefined} show={show} />
      </TableScroll>
    );
  return (
    <>
      <PageHeader
        title={W.title}
        description={access.all ? W.about : W.mine}
        actions={
          <>
            {access.all ? (
              <a
                href={`/hours/export${file.size > 0 ? `?${file.toString()}` : ""}`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.excel}
              </a>
            ) : null}
            {add}
          </>
        }
      />
      {access.state === "read" ? <PartNote part="hours" /> : null}
      {done ? (
        <Alert tone="success" className="mb-5">
          {done}
        </Alert>
      ) : null}
      {access.all ? <HoursTabs here={tab} /> : null}
      {!access.all && access.me === null ? <Alert tone="info">{W.notLinked}</Alert> : filters}
      {!access.all && access.me === null ? null : tab === "people" ? (
        <PeopleHours
          db={supabase}
          month={month ?? today.slice(0, 7)}
          page={pageFrom(query.page)}
          names={access.names}
        />
      ) : (
        rowsHere
      )}
    </>
  );
}
