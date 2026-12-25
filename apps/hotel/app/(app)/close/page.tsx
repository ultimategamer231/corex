import type { Currency } from "@corex/core/money";
import { money } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { ArrowLeftRight, Check, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Facts, Note } from "@/components/bits";
import { CountForm } from "@/components/count-form";
import { FormDialog } from "@/components/form-dialog";
import { Cell, Head, HotelTable, WIDE } from "@/components/table";
import { must } from "@/lib/action";
import { clockTime } from "@/lib/board";
import { moveName } from "@/lib/cash";
import { addDays, fullDay, shortDay } from "@/lib/days";
import { CURRENCY_NAMES, methodName } from "@/lib/money";
import { getSettings } from "@/lib/org";
import { DESK, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { staffNames } from "@/lib/staff";
import { getToday } from "@/lib/today";
import { closeDay, countCash, explainCount, moveCash } from "./actions";

export const metadata: Metadata = { title: "Closing the day" };

/** "US$5.00 too little", or "No difference". */
function difference(minor: number, currency: string): string {
  if (minor === 0) return "No difference";
  return `${money(Math.abs(minor), currency)} ${minor < 0 ? "too little" : "too much"}`;
}

export default async function ClosePage({
  searchParams,
}: {
  searchParams: Promise<{ again?: string }>;
}) {
  const { supabase, member } = await requireRoles(DESK);
  must(await supabase.rpc("catch_up"));
  const again = (await searchParams).again === "1";
  const [today, { timezone }, nameOf, waiting, closed] = await Promise.all([
    getToday(),
    getSettings(),
    staffNames(supabase),
    supabase.from("cash_counts").select("*").eq("state", "waiting").maybeSingle().then(rows),
    supabase
      .from("closed_days")
      .select("*, cash_counts (usd_minor, lrd_minor, usd_expected, lrd_expected, counted_by, note)")
      .order("day", { ascending: false })
      .limit(30)
      .then(rows),
  ]);
  const last = closed[0]?.day ?? null;
  const office = memberHas(member, OFFICE);
  const count = again ? null : waiting;
  const done = last !== null && last >= today;
  const step = done ? 3 : count ? 2 : 1;
  const yesterday = addDays(today, -1);
  const days = [
    { day: today, label: `Today, ${fullDay(today)}` },
    ...(last !== null && last < yesterday
      ? [{ day: yesterday, label: `Yesterday, ${fullDay(yesterday)}` }]
      : []),
  ];
  // In the morning the day that was forgotten comes first.
  if (days.length > 1 && Number(clockTime(new Date(), timezone).slice(0, 2)) < 15) days.reverse();
  const [moves, others, tries, silent] = count
    ? await Promise.all([
        supabase.rpc("count_sheet", { p_id: count.id }).then(rows),
        selectAll((from, to) =>
          supabase
            .from("bill_payments")
            .select("id, method, currency, amount_minor, state")
            .neq("method", "cash")
            .or(`counted_day.eq.${count.day},state.eq.to_check`)
            .order("id")
            .range(from, to),
        ),
        supabase
          .from("cash_counts")
          .select("id, usd_minor, lrd_minor, counted_at, counted_by")
          .eq("day", count.day)
          .eq("state", "again")
          .order("counted_at")
          .then(rows),
        supabase.rpc("silent_computers").then(rows),
      ])
    : [[], [], [], []];
  const steps = ["Count the cash", "Look at the difference", "The Manager closes the day"];
  const differs =
    count !== null &&
    (count.usd_minor !== count.usd_expected || count.lrd_minor !== count.lrd_expected);
  const mine = count?.counted_by === member.userId;
  return (
    <>
      <PageHeader
        title="Closing the day"
        description={`${fullDay(count?.day ?? today)}, ${clockTime(new Date(), timezone)}`}
        actions={
          office ? (
            <FormDialog
              trigger={
                <>
                  <ArrowLeftRight aria-hidden="true" />
                  Put in or take out
                </>
              }
              title="Put money in the box, or take it out"
              description="Change for the morning, or money for the bank. Your name and the reason are kept."
              action={moveCash}
            >
              <div className="grid grid-cols-2 gap-4">
                <FormField name="into" label="What">
                  <Select defaultValue="in">
                    <option value="in">Put in</option>
                    <option value="out">Take out</option>
                  </Select>
                </FormField>
                <FormField name="currency" label="Currency">
                  <Select defaultValue="USD">
                    {Object.entries(CURRENCY_NAMES).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>
              <FormField name="amount" label="Amount" required>
                <Input inputMode="decimal" autoComplete="off" />
              </FormField>
              <FormField name="reason" label="Why?" required>
                <Input maxLength={300} autoComplete="off" />
              </FormField>
            </FormDialog>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-6">
        <ol className="grid gap-3 md:grid-cols-3">
          {steps.map((name, i) => {
            const now = !done && step === i + 1;
            const past = done || step > i + 1;
            return (
              <li
                key={name}
                aria-current={now ? "step" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl border bg-background p-3.5",
                  now ? "border-primary bg-tint" : "border-border",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-flex size-8 shrink-0 items-center justify-center rounded-full border-[1.5px] font-bold [&_svg]:size-4",
                    past
                      ? "border-primary bg-primary text-white"
                      : now
                        ? "border-primary text-primary"
                        : "border-border-strong/60 text-ink-soft",
                  )}
                >
                  {past ? <Check /> : i + 1}
                </span>
                <span className="font-semibold">
                  {name}
                  {past ? <span className="sr-only">, done</span> : null}
                </span>
              </li>
            );
          })}
        </ol>
        {done ? (
          <Alert tone="success" className="w-full">
            {fullDay(last)} is closed. Money from now on belongs to the next day.
          </Alert>
        ) : count ? (
          <>
            <div className="grid items-start gap-6 lg:grid-cols-2">
              {(
                [
                  ["USD", count.usd_start, count.usd_expected, count.usd_minor],
                  ["LRD", count.lrd_start, count.lrd_expected, count.lrd_minor],
                ] as [Currency, number, number, number][]
              ).map(([c, start, expected, counted]) => (
                <Panel
                  key={c}
                  id={c.toLowerCase()}
                  title={CURRENCY_NAMES[c]}
                  caption="Cash box at the front desk"
                >
                  <Facts
                    rows={[
                      ["Left from the last closing", money(start, c)],
                      ...moves
                        .filter((m) => m.currency === c)
                        .map((m): [string, string] => [moveName(m.kind), money(m.amount_minor, c)]),
                      ["Should be there", money(expected, c)],
                      ["Counted", money(counted, c)],
                    ]}
                  />
                  <p
                    className={cn(
                      "mt-4 rounded-lg px-4 py-3 font-display text-lg font-bold",
                      counted === expected
                        ? "bg-tint text-primary-dark"
                        : "bg-warning-subtle text-warning",
                    )}
                  >
                    {difference(counted - expected, c)}
                  </p>
                </Panel>
              ))}
            </div>
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <Panel id="next" title={mine || !office ? "For the Manager" : "Close the day"}>
                <div className="flex flex-col gap-4">
                  <p className="text-[15px] text-ink-soft">
                    Counted by {nameOf(count.counted_by)} at {clockTime(count.counted_at, timezone)}
                    .
                    {tries.length > 0
                      ? ` Counted before: ${tries
                          .map(
                            (t) =>
                              `${money(t.usd_minor, "USD")} and ${money(t.lrd_minor, "LRD")} by ${nameOf(t.counted_by)}`,
                          )
                          .join("; ")}.`
                      : ""}
                  </p>
                  {count.note ? (
                    <p className="text-[15px]">
                      <strong>Why:</strong> {count.note}
                    </p>
                  ) : null}
                  {mine || !office ? (
                    differs && !count.note ? (
                      <ActionForm action={explainCount} aria-label="Explain the difference">
                        <input type="hidden" name="id" value={count.id} />
                        <FormField name="note" label="Why is there a difference?" required>
                          <Input maxLength={500} autoComplete="off" />
                        </FormField>
                        <SubmitButton variant="accent" className="self-start">
                          Send to the Manager
                        </SubmitButton>
                      </ActionForm>
                    ) : (
                      <p className="font-semibold">
                        Sent. Somebody else, a Manager or the Owner, closes the day now.
                      </p>
                    )
                  ) : (
                    <ActionForm action={closeDay} aria-label="Close the day" resetOnSuccess={false}>
                      <input type="hidden" name="id" value={count.id} />
                      <div className="grid grid-cols-2 gap-4">
                        <FormField name="usd" label="Take out, US$" hint="For the safe or the bank">
                          <Input inputMode="decimal" autoComplete="off" />
                        </FormField>
                        <FormField name="lrd" label="Take out, L$">
                          <Input inputMode="decimal" autoComplete="off" />
                        </FormField>
                      </div>
                      <FormField
                        name="note"
                        label="Note"
                        hint="The Owner reads this"
                        required={differs && !count.note}
                      >
                        <Input maxLength={500} autoComplete="off" />
                      </FormField>
                      {silent.length > 0 ? (
                        <>
                          <Alert tone="warning" className="w-full">
                            {silent
                              .map((c) =>
                                c.waiting > 0
                                  ? `${c.name} (D${c.number}) has ${c.waiting} ${c.waiting === 1 ? "record" : "records"} that did not arrive yet.`
                                  : `${c.name} (D${c.number}) was last heard on ${shortDay(c.seen_at.slice(0, 10))} at ${clockTime(c.seen_at, timezone)}.`,
                              )
                              .join(" ")}{" "}
                            Connect it first, so its work belongs to this day.
                          </Alert>
                          <FormField
                            name="unsent"
                            label="Or write why you close without it"
                            hint="Its work then belongs to the next day"
                          >
                            <Input maxLength={300} autoComplete="off" />
                          </FormField>
                        </>
                      ) : null}
                      <SubmitButton variant="accent" className="self-start">
                        <Lock aria-hidden="true" />
                        Close {shortDay(count.day)}
                      </SubmitButton>
                    </ActionForm>
                  )}
                  <Link
                    href="/close?again=1"
                    className={buttonVariants({
                      variant: "secondary",
                      size: "sm",
                      className: "self-start",
                    })}
                  >
                    Count again
                  </Link>
                </div>
              </Panel>
              <div className="flex flex-col gap-6">
                <Panel id="other" title="Not in the box">
                  {others.length === 0 ? (
                    <p className="text-[15px] text-ink-soft">
                      No mobile money or bank payments today.
                    </p>
                  ) : (
                    <Facts
                      rows={(["mobile_money", "bank"] as const).flatMap((m) =>
                        (["USD", "LRD"] as const).flatMap((c) =>
                          (["counted", "to_check"] as const).flatMap((state) => {
                            const list = others.filter(
                              (p) => p.method === m && p.currency === c && p.state === state,
                            );
                            return list.length === 0
                              ? []
                              : ([
                                  [
                                    `${methodName(m)}, ${state === "counted" ? "checked" : "still to check"}`,
                                    money(
                                      list.reduce((t, p) => t + p.amount_minor, 0),
                                      c,
                                    ),
                                  ],
                                ] as [string, string][]);
                          }),
                        ),
                      )}
                    />
                  )}
                </Panel>
                <Note icon={<Lock />}>
                  After closing, this day never changes. A correction becomes a new line on the next
                  day.
                </Note>
              </div>
            </div>
          </>
        ) : (
          <CountForm action={countCash} days={days} />
        )}
        {closed.length > 0 ? (
          <Panel id="closed" title="Closed days">
            <HotelTable label="Closed days" bare>
              <Head
                columns={[
                  "Day",
                  { label: "US dollars", right: true },
                  { label: "Liberian dollars", right: true },
                  { label: "Closed by", wide: true },
                ]}
              />
              <tbody>
                {closed.map((d) => {
                  const c = d.cash_counts;
                  const cell = (counted: number, expected: number, currency: string) => (
                    <>
                      <span className="font-semibold">{money(counted, currency)}</span>
                      <span
                        className={
                          counted === expected
                            ? "block text-sm text-muted"
                            : "block text-sm font-semibold text-warning"
                        }
                      >
                        {difference(counted - expected, currency)}
                      </span>
                    </>
                  );
                  return (
                    <tr key={d.day}>
                      <Cell className="min-w-36 font-semibold">
                        {d.from_day === d.day
                          ? shortDay(d.day)
                          : `${shortDay(d.from_day)} to ${shortDay(d.day)}`}
                        {(d.note ?? c.note) ? (
                          <span className="block text-sm font-normal text-ink-soft">
                            {[c.note, d.note].filter(Boolean).join(". ")}
                          </span>
                        ) : null}
                      </Cell>
                      <Cell right>{cell(c.usd_minor, c.usd_expected, "USD")}</Cell>
                      <Cell right>{cell(c.lrd_minor, c.lrd_expected, "LRD")}</Cell>
                      <Cell className={WIDE}>
                        {nameOf(d.closed_by)}
                        <span className="block text-sm text-muted">
                          Counted by {nameOf(c.counted_by)}
                        </span>
                      </Cell>
                    </tr>
                  );
                })}
              </tbody>
            </HotelTable>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
