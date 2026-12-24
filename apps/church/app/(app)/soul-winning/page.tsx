import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { TabLinks } from "@corex/ui/components/tab-links";
import { cn } from "@corex/ui/lib/utils";
import { AlarmClock, Calendar, CalendarDays, Sprout, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { BranchField } from "@/components/branch-field";
import { ContactFields } from "@/components/contact-fields";
import { FormDialog } from "@/components/form-dialog";
import { Panel } from "@/components/panel";
import { getBranches } from "@/lib/branches";
import { getSettings } from "@/lib/org";
import {
  boardLine,
  byDue,
  type Contact,
  nextWords,
  plusDays,
  quarterStart,
  STAGE_NAME,
  STAGES,
} from "@/lib/souls";
import { choices, openContacts, soulsAccess } from "@/lib/souls-data";
import { saveContact } from "./actions";

export const metadata: Metadata = { title: "Soul-winning" };

/** So many in a column before "n more". */
const SHOWN = 5;
type Params = { team?: string; show?: string; all?: string };

/** From the first contact to a member, one column for each step. */
export default async function SoulWinningPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, office } = await soulsAccess();
  const [params, settings, branches] = await Promise.all([
    searchParams,
    getSettings(),
    getBranches(),
  ]);
  const today = todayIso(settings.timezone);
  const branch = branches.current?.id;
  const stoppedQuery = supabase.rpc("contact_list", {}).eq("stage", "stopped");
  const [everybody, options, totals, stopped] = await Promise.all([
    openContacts(supabase, today, branch),
    office ? choices(supabase, branch) : null,
    office
      ? supabase
          .rpc("contact_totals", {
            p_branch: (branch ?? null) as string,
            p_from: quarterStart(today),
            p_until: today,
          })
          .then(rows)
          .then((r) => r[0] ?? null)
      : null,
    (branch ? stoppedQuery.eq("branch_id", branch) : stoppedQuery)
      .order("stage_on", { ascending: false })
      .order("id")
      .limit(50)
      .then(rows)
      .then((r) => r as Contact[]),
  ]);
  const following = everybody.filter((c) => c.stage !== "joined");
  const joined = everybody.length - following.length;
  const teams = [
    ...new Map(following.flatMap((c) => (c.team ? [[c.department_id ?? "", c.team]] : []))),
  ].toSorted((a, b) => (a[1] ?? "").localeCompare(b[1] ?? ""));
  const team = teams.find(([id]) => id === params.team)?.[0];
  const mine = office && params.show === "mine";
  const showStopped = params.show === "stopped" && stopped.length > 0;
  const shown = everybody
    .filter((c) => (team ? c.department_id === team : true) && (mine ? c.mine : true))
    .toSorted(byDue);
  const week = plusDays(today, 7);
  const due = shown.filter((c) => c.next_on && c.next_on <= week && c.stage !== "joined");
  const count = (id: string) => following.filter((c) => c.department_id === id).length;
  const tabs = [
    { href: "/soul-winning", label: office ? "All teams" : "On the way", active: !team && !mine },
    ...(office
      ? teams.map(([id, name]) => ({
          href: `/soul-winning?team=${id}`,
          label: `${name} (${count(id ?? "")})`,
          active: team === id,
        }))
      : []),
    ...(stopped.length > 0
      ? [{ href: "/soul-winning?show=stopped", label: "Stopped", active: showStopped }]
      : []),
  ].map((t) => (showStopped && t.label !== "Stopped" ? { ...t, active: false } : t));
  const more = (stage: string) => {
    const query = new URLSearchParams();
    if (team) query.set("team", team);
    if (mine) query.set("show", "mine");
    query.set("all", stage);
    return `/soul-winning?${query}`;
  };
  return (
    <>
      <PageHeader
        title="Soul-winning"
        description={`${following.length} ${following.length === 1 ? "person" : "people"} in follow-up${
          joined > 0 ? `, ${joined} joined in the last 30 days` : ""
        }`}
        actions={
          <>
            {office ? (
              <Link
                href={mine ? "/soul-winning" : "/soul-winning?show=mine"}
                className={buttonVariants({ variant: "secondary" })}
              >
                <CalendarDays aria-hidden="true" />
                {mine ? "Everybody" : "My people"}
              </Link>
            ) : null}
            <FormDialog
              trigger={
                <>
                  <UserPlus aria-hidden="true" />
                  Add a person
                </>
              }
              variant="accent"
              title="Add a person"
              description={
                office
                  ? "Somebody the church met. Guests who ask for a visit at the door are added by themselves."
                  : "Somebody you met. You follow them up; the office sees them too."
              }
              action={saveContact}
            >
              <ContactFields
                id={randomUUID()}
                today={today}
                teams={options?.teams ?? null}
                followers={options?.followers ?? null}
              />
              <BranchField branches={branches} />
            </FormDialog>
          </>
        }
      />
      {tabs.length > 1 ? <TabLinks label="Teams" className="mb-6" tabs={tabs} /> : null}
      {showStopped ? (
        <Panel title="Nobody follows them up any more">
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {stopped.map((c) => (
              <Person key={c.id} contact={c} />
            ))}
          </ul>
        </Panel>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={<Sprout />}
          title={mine ? "Nobody is given to you" : "Nobody in follow-up"}
          description="People you meet appear here, and guests who ask for a visit, prayer or membership."
        />
      ) : (
        <>
          <div className="grid items-start gap-3 md:grid-cols-2 lg:grid-cols-5">
            {STAGES.map((stage) => {
              const all = shown.filter((c) => c.stage === stage);
              const open = params.all === stage ? all : all.slice(0, SHOWN);
              return (
                <section
                  key={stage}
                  aria-labelledby={`stage-${stage}`}
                  className={cn(
                    "min-w-0 rounded-xl bg-surface-muted p-3",
                    all.length === 0 && "max-md:hidden",
                  )}
                >
                  <h2
                    id={`stage-${stage}`}
                    className="flex items-center justify-between gap-2 px-1 pb-3 font-bold"
                  >
                    {STAGE_NAME[stage]}
                    <span className="text-ink-soft">{all.length}</span>
                  </h2>
                  <ul className="flex flex-col gap-2.5">
                    {open.map((c) => (
                      <Person key={c.id} contact={c} />
                    ))}
                  </ul>
                  {all.length > open.length ? (
                    <Link
                      href={more(stage)}
                      scroll={false}
                      className="mt-1 flex min-h-11 items-center justify-center text-[15px] font-semibold text-primary underline underline-offset-4"
                    >
                      {all.length - open.length} more
                      <span className="sr-only"> in {STAGE_NAME[stage]}</span>
                    </Link>
                  ) : null}
                </section>
              );
            })}
          </div>
          <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
            <Panel title="Calls and visits this week">
              {due.length === 0 ? (
                <p className="text-[15px] text-ink-soft">Nothing is due in the next seven days.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border-subtle">
                  {due.slice(0, 12).map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center gap-x-3 py-1.5">
                      <Link
                        href={`/soul-winning/${c.id}`}
                        className="inline-flex min-h-11 flex-1 items-center font-semibold text-primary underline-offset-4 hover:underline"
                      >
                        {c.name}
                      </Link>
                      <Next contact={c} />
                      {office ? (
                        <span className="w-full text-sm text-ink-soft">
                          {c.follower_name ?? "Nobody follows up yet"}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            {totals ? (
              <Panel title="This quarter">
                <dl className="flex flex-col divide-y divide-border-subtle text-[17px]">
                  {[
                    ["People met", totals.met] as const,
                    ["Visited at least once", totals.visited] as const,
                    ["Joined the church", totals.joined] as const,
                  ].map(([label, n]) => (
                    <div key={label} className="flex items-center justify-between gap-3 py-2.5">
                      <dt>{label}</dt>
                      <dd className="font-bold">{n.toLocaleString("en-US")}</dd>
                    </div>
                  ))}
                </dl>
              </Panel>
            ) : null}
          </div>
        </>
      )}
    </>
  );
}

function Next({ contact: c }: { contact: Contact }) {
  const Icon = c.late ? AlarmClock : Calendar;
  return (
    <span
      className={cn(
        "flex items-center gap-1.5 text-sm font-medium",
        c.late ? "text-warning" : "text-ink-soft",
      )}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {nextWords(c)}
    </span>
  );
}

function Person({ contact: c }: { contact: Contact }) {
  return (
    <li>
      <Link
        href={`/soul-winning/${c.id}`}
        className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-border bg-background p-3 transition-colors hover:border-primary"
      >
        <span className="font-bold break-words">{c.name}</span>
        <span className="line-clamp-2 text-sm break-words text-ink-soft">{boardLine(c)}</span>
        <Next contact={c} />
      </Link>
    </li>
  );
}
