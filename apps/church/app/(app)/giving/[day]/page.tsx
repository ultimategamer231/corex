import { ConfirmAction } from "@corex/product/components/confirm-action";
import { date } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { Check, ChevronLeft, Lock, Mail } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import type * as React from "react";
import { z } from "zod";
import { FormField } from "@/components/action-form";
import { CountForm, CountTable } from "@/components/count-form";
import { FormDialog } from "@/components/form-dialog";
import {
  CancelEnvelope,
  CorrectGift,
  CorrectionList,
  GiftRow,
  TypeAndAmount,
  WhoGave,
} from "@/components/giving-parts";
import { Panel } from "@/components/panel";
import { Tick } from "@/components/tick";
import { getBranches } from "@/lib/branches";
import { count } from "@/lib/attendance";
import { clock, longDay } from "@/lib/door";
import {
  amounts,
  type Correction,
  type CountState,
  CURRENCY_NAME,
  differentWords,
  type Gift,
  inOrder,
  lineKey,
  type Lines,
  lookTwice,
  sumLines,
} from "@/lib/giving";
import { givingAccess } from "@/lib/giving-access";
import { givingTypes } from "@/lib/giving-data";
import { getSettings } from "@/lib/org";
import { addEnvelope, addForgotten, closeDay, correctCount, removeDay } from "../actions";

export const metadata: Metadata = { title: "Offering" };

/** How many envelopes are shown before "See all". */
const FIRST = 10;

/** The count after its approved corrections; undefined when there are none. */
function corrected(
  total: Lines | null,
  corrections: Correction[],
  typeId: (name: string) => string | undefined,
): Lines | undefined {
  const changes = corrections.filter((c) => c.status === "approved" && c.changes_total);
  if (!total || changes.length === 0) return undefined;
  const lines = { ...total };
  for (const c of changes) {
    const key = lineKey(typeId(c.type) ?? "", c.currency);
    lines[key] = (lines[key] ?? 0) + c.amount_minor;
  }
  return lines;
}

export default async function DayPage({
  params,
  searchParams,
}: {
  params: Promise<{ day: string }>;
  searchParams: Promise<{ all?: string }>;
}) {
  const access = await givingAccess();
  const { supabase } = access;
  const id = z.uuid().safeParse((await params).day).data;
  if (!id) notFound();
  const day = await supabase
    .from("giving_days")
    .select("id, branch_id, held_on, status, closed_at")
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!day) notFound();
  const [settings, branches, types, state, people, corrections, gifts, query] = await Promise.all([
    getSettings(),
    getBranches(),
    givingTypes(supabase),
    supabase.rpc("count_state", { p_day: id }).then((r) => rows(r) as unknown as CountState),
    supabase.rpc("people_on", { p_branch: day.branch_id, p_on: day.held_on }).then(rows),
    access.totals
      ? selectAll((from, to) =>
          supabase
            .rpc("correction_list", { p_day: id })
            .order("asked_at", { ascending: false })
            .order("id")
            .range(from, to),
        )
      : [],
    access.givers
      ? selectAll((from, to) =>
          supabase
            .rpc("gift_list", { p_day: id })
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to),
        )
      : [],
    searchParams,
  ]);
  const envelopes = gifts as Gift[];
  const asked = corrections as Correction[];
  const open = day.status === "open";
  // A currency the church stopped using still shows on the days it was counted.
  const currencies = inOrder([
    ...settings.enabledCurrencies,
    ...(["LRD", "USD"] as const).filter((c) => sumLines(state.total ?? {}, c) > 0),
  ]);
  const inUse = types.filter(
    (t) => t.active || Object.keys(state.mine ?? {}).some((k) => k.startsWith(t.id)),
  );
  const twice = open ? lookTwice(envelopes) : new Set<string>();
  const shown = query.all === undefined ? envelopes.slice(0, FIRST) : envelopes;
  const came = people.at(0);
  const branch = branches.several ? branches.all.find((b) => b.id === day.branch_id) : null;
  const when = (at: string) => {
    const on = date(at, settings.timezone);
    const time = clock(at, settings.timezone);
    return on === date(day.held_on, "UTC") ? time : `${on}, ${time}`;
  };
  const total = amounts(
    Object.entries(state.total ?? {}).map(([key, amount]) => ({
      currency: key.split(":")[1] ?? "",
      amount,
    })),
  );
  const hidden = (
    <>
      <input type="hidden" name="id" value={randomUUID()} />
      <input type="hidden" name="day" value={id} />
    </>
  );
  return (
    <>
      <Link
        href="/giving"
        className="-mt-2 mb-1 inline-flex min-h-11 items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline"
      >
        <ChevronLeft aria-hidden="true" className="size-5" />
        Giving
      </Link>
      <PageHeader
        title={longDay(day.held_on)}
        description={
          [branch?.name, came?.people ? `${came.services}, ${came.people} people` : null]
            .filter(Boolean)
            .join(", ") || "Cash given this day"
        }
        actions={
          access.treasurer && open ? (
            <>
              <FormDialog
                trigger={
                  <>
                    <Mail aria-hidden="true" />
                    Add an envelope
                  </>
                }
                title="Add an envelope"
                description="Whose part of the counted money this was. Cash only."
                action={addEnvelope}
                submit="Save and next"
                keepOpen
              >
                <input type="hidden" name="id" value={randomUUID()} />
                <input type="hidden" name="branch" value={day.branch_id} />
                <input type="hidden" name="date" value={day.held_on} />
                <WhoGave />
                <TypeAndAmount types={types} currencies={currencies} />
              </FormDialog>
              {state.agreed ? (
                <ConfirmAction
                  action={closeDay}
                  fields={{ day: id }}
                  triggerLabel={
                    <>
                      <Lock aria-hidden="true" />
                      Close the day
                    </>
                  }
                  triggerVariant="accent"
                  triggerSize="md"
                  variant="primary"
                  title={`Close ${longDay(day.held_on)}?`}
                  description={`${total} counted. After this, only a dated correction that a pastor approves can change it.${twice.size > 0 ? " Some envelopes look written down twice: check them first." : ""}`}
                  confirmLabel="Close the day"
                />
              ) : null}
            </>
          ) : undefined
        }
      />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel
            title="Offering count"
            actions={
              state.agreed ? (
                <Badge variant="brand">
                  <Check aria-hidden="true" className="size-3.5" />
                  Two people agree
                </Badge>
              ) : undefined
            }
          >
            <div className="flex flex-col gap-4">
              {state.different.length > 0 ? (
                <Alert tone="warning">
                  The counts are not the same: {differentWords(state.different, types)}. Count that
                  again, each of you, and change your count if it was wrong.
                </Alert>
              ) : !state.agreed && state.mine ? (
                <Alert tone="info">
                  Your count is saved. Now somebody else counts, from their own sign-in.
                </Alert>
              ) : null}
              {state.total ? (
                <CountTable
                  label="Offering count"
                  lines={state.total}
                  types={types}
                  currencies={currencies}
                  corrected={corrected(
                    state.total,
                    asked,
                    (name) => types.find((t) => t.name === name)?.id,
                  )}
                />
              ) : state.agreed ? (
                <p className="text-[15px] text-ink-soft">
                  Two people counted this offering and agree. You see the total of an offering you
                  counted yourself.
                </p>
              ) : state.mine ? (
                <CountTable
                  label="My count"
                  lines={state.mine}
                  types={types}
                  currencies={currencies}
                />
              ) : null}
              {open && (!state.agreed || state.mine) ? (
                <CountForm day={id} mine={state.mine} types={inUse} currencies={currencies} />
              ) : null}
            </div>
          </Panel>
          {access.givers ? (
            <Panel
              title={`Envelopes with a name (${envelopes.filter((g) => g.status === "confirmed").length})`}
            >
              {envelopes.length === 0 ? (
                <p className="text-[15px] text-muted">
                  None. Money without an envelope is only in the count.
                </p>
              ) : (
                <>
                  <ul className="flex flex-col divide-y divide-border-subtle">
                    {shown.map((g) => (
                      <GiftRow key={g.id} gift={g} twice={twice.has(g.id)}>
                        {access.treasurer && g.status === "confirmed" && g.now_minor > 0 ? (
                          open ? (
                            <CancelEnvelope gift={g} />
                          ) : (
                            <CorrectGift gift={g} />
                          )
                        ) : null}
                      </GiftRow>
                    ))}
                  </ul>
                  {shown.length < envelopes.length ? (
                    <Link
                      href={`/giving/${id}?all`}
                      scroll={false}
                      className="mt-2 inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
                    >
                      See all {envelopes.length}
                    </Link>
                  ) : null}
                </>
              )}
            </Panel>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title={open ? "Before the day is closed" : "Closed"}>
            <ol className="flex flex-col gap-4">
              {state.counts.map((c, i) => (
                <Step
                  key={c.at}
                  done
                  title={`${i === 0 ? "Counted" : "Counted again"} by ${c.name}${c.me ? " (you)" : ""}`}
                >
                  {when(c.at)}
                  {c.times > 1 ? `, after ${count(c.times - 1, "change", "changes")}` : ""}
                </Step>
              ))}
              {state.counts.length < 2 ? (
                <>
                  {state.counts.length === 0 ? <Step number={1} title="One person counts" /> : null}
                  <Step number={2} title="Somebody else counts again">
                    From their own sign-in, without seeing the first count
                  </Step>
                </>
              ) : null}
              {open ? (
                <Step
                  number={state.counts.length < 2 ? 3 : state.counts.length + 1}
                  title="The treasurer closes the day"
                >
                  After this, only a dated correction
                </Step>
              ) : (
                <Step done title="Closed by the treasurer">
                  {day.closed_at ? when(day.closed_at) : null}
                </Step>
              )}
            </ol>
            {access.treasurer && open && state.counts.length === 0 && envelopes.length === 0 ? (
              <div className="mt-4">
                <ConfirmAction
                  action={removeDay}
                  fields={{ day: id }}
                  triggerLabel="Remove this day"
                  title="Remove this day?"
                  description="Nothing was written down for it yet."
                  confirmLabel="Remove it"
                />
              </div>
            ) : null}
          </Panel>
          {access.totals && !open ? (
            <Panel title="Corrections after closing">
              {asked.length === 0 ? (
                <p className="text-[15px] text-muted">None.</p>
              ) : (
                <CorrectionList corrections={asked} access={access} timezone={settings.timezone} />
              )}
              {access.treasurer ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <FormDialog
                    trigger="Correct the count"
                    size="sm"
                    title="Correct the count"
                    description="A pastor approves it, and it is dated that day. The closed day stays as it is."
                    action={correctCount}
                    submit="Ask for the correction"
                  >
                    {hidden}
                    <FormField name="direction" label="The money was" required>
                      <Select defaultValue="">
                        <option value="">Choose</option>
                        <option value="less">Less than what was counted</option>
                        <option value="more">More than what was counted</option>
                      </Select>
                    </FormField>
                    <TypeAndAmount types={types} currencies={currencies} old />
                    <FormField name="reason" label="What went wrong" required>
                      <Input maxLength={200} />
                    </FormField>
                  </FormDialog>
                  <FormDialog
                    trigger="Add a forgotten envelope"
                    size="sm"
                    title="Add a forgotten envelope"
                    description="For an envelope nobody wrote down before the day was closed. A pastor approves it."
                    action={addForgotten}
                    submit="Ask for the correction"
                  >
                    {hidden}
                    <WhoGave />
                    <TypeAndAmount types={types} currencies={currencies} old />
                    <Tick name="total" label="This money was not in the count either" />
                    <FormField name="reason" label="What went wrong" required>
                      <Input maxLength={200} />
                    </FormField>
                  </FormDialog>
                </div>
              ) : null}
            </Panel>
          ) : null}
        </div>
      </div>
      {currencies.length > 1 ? (
        <p className="mt-6 text-[15px] text-ink-soft">
          {CURRENCY_NAME.LRD} and {CURRENCY_NAME.USD} are always counted apart.
        </p>
      ) : null}
    </>
  );
}

function Step({
  title,
  number,
  done = false,
  children,
}: {
  title: string;
  number?: number;
  done?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span
        className={
          done
            ? "flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
            : "flex size-9 shrink-0 items-center justify-center rounded-full border-2 border-border-strong font-bold"
        }
      >
        {done ? <Check aria-label="Done" className="size-5" /> : number}
      </span>
      <div className="min-w-0">
        <p className="font-semibold break-words">{title}</p>
        {children ? <p className="text-sm text-ink-soft">{children}</p> : null}
      </div>
    </li>
  );
}
