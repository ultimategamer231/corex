import { WriteLink } from "@/components/reads";
import { Input } from "@corex/ui/components/input";
import { buttonVariants } from "@corex/ui/components/button";
import { rows } from "@corex/product/queries";
import { Lock, Plus } from "lucide-react";
import Link from "next/link";
import { closeYear } from "@/app/(app)/closing/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { Pages } from "@/components/pages";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { HAND_LOOK, type MonthName, type Year } from "@/lib/closing";
import { demoInstance } from "@/lib/demo";
import { pageHref, readPage } from "@/lib/read-page";
import type { Show } from "@/lib/show";
import type { FinanceDb } from "@/lib/supabase";
import type { BookedLine } from "@/lib/hand-entry";
import { words } from "@/words";
import { Tick } from "./tick";

const W = words.closing;
const H = W.hand;

/** One side of an entry by hand. */
export const sideOf = (lines: unknown) =>
  (lines as BookedLine[]).reduce((sum, l) => sum + (l.debit ?? 0), 0);

/** The end of a business year: its last entries, and closing it for good (FIN-36). */
export async function YearCard({
  db,
  year,
  years,
  months,
  today,
  owner,
  page: asked,
  currency,
  show,
}: {
  db: FinanceDb;
  year: Year;
  years: Year[];
  months: { state: MonthName }[];
  today: string;
  owner: boolean;
  page: number;
  currency: string;
  show: Show;
}) {
  const [{ list, total, page }, waiting] = await Promise.all([
    readPage(asked, (from, to) =>
      db
        .from("hand_entries")
        .select("id, memo, lines, state, made_name, made_at", { count: "exact" })
        .eq("kind", "year_end")
        .eq("entry_date", year.ends_on)
        .order("made_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    db
      .from("hand_entries")
      .select("id")
      .eq("kind", "year_end")
      .eq("entry_date", year.ends_on)
      .eq("state", "waiting")
      .limit(1)
      .then(rows),
  ]);
  const over = year.ends_on < today;
  const closed = year.state === "closed";
  const own = months.filter((m) => m.state !== "before");
  const done = own.filter((m) => m.state === "closed").length;
  // Entries are taken until the year after it is closed.
  const takes = over && !years.some((y) => y.starts_on > year.ends_on && y.state === "closed");
  const first = !closed && years.some((y) => y.ends_on < year.starts_on && y.state === "open");
  const stop =
    done < own.length
      ? W.yearFirst.months
      : first
        ? W.yearFirst.before
        : waiting.length > 0
          ? W.yearFirst.entries
          : owner
            ? null
            : W.yearFirst.owner;
  return (
    <>
      {over || total > 0 ? (
        <TableScroll
          label={W.yearEnd}
          head={
            <CardHead id="year-end" title={W.yearEnd}>
              {takes ? (
                <WriteLink
                  href={`/journal/new?kind=year_end&date=${year.ends_on}`}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  {W.yearEndNew}
                </WriteLink>
              ) : null}
              <p className="w-full text-[15px] text-muted">
                {W.yearEndAbout} {total === 0 ? W.yearEndNone : null}
              </p>
            </CardHead>
          }
          foot={
            <Pages
              label={W.yearEnd}
              page={page}
              total={total}
              hrefFor={pageHref("/closing", { year: year.starts_on.slice(0, 7) })}
            />
          }
        >
          {total > 0 ? (
            <Table>
              <thead>
                <tr>
                  <Th>{W.what}</Th>
                  <Th className="@max-2xl:hidden">{W.who}</Th>
                  <Th numeric>{W.amount}</Th>
                  <Th className="@max-xl:hidden">{W.state}</Th>
                </tr>
              </thead>
              <tbody>
                {list.map((e) => {
                  const state = (
                    <State look={HAND_LOOK[e.state] ?? "quiet"}>
                      {H.states[e.state as keyof typeof H.states]}
                    </State>
                  );
                  return (
                    <tr key={e.id}>
                      <Td className="py-1">
                        <Link
                          href={`/journal/by-hand/${e.id}`}
                          className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2"
                        >
                          {e.memo}
                        </Link>
                        <div className="pb-1 @xl:hidden">{state}</div>
                      </Td>
                      <Td className="@max-2xl:hidden">{e.made_name}</Td>
                      <Td numeric>{show.money(sideOf(e.lines), currency)}</Td>
                      <Td className="@max-xl:hidden">{state}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          ) : null}
        </TableScroll>
      ) : null}
      <Card aria-labelledby="close-year" className="p-4 sm:p-6">
        <h2
          id="close-year"
          className="flex items-center gap-2 font-display text-[19px] leading-snug font-bold"
        >
          {closed ? <Lock className="size-[18px] text-primary" aria-hidden="true" /> : null}
          {closed ? W.yearIsClosed(year.name) : W.closeYear(year.name)}
        </h2>
        <p className="mt-1 max-w-[720px] text-muted">
          {closed
            ? W.yearClosedAbout
            : over
              ? `${W.yearMonths(done, own.length)} ${W.yearAbout}`
              : `${W.yearRunning(show.day(year.ends_on))} ${W.yearMonths(done, own.length)}`}
        </p>
        {closed || !over ? null : stop ? (
          <p className="mt-2 font-semibold">{stop}</p>
        ) : (
          <ActionForm
            action={closeYear}
            aria-label={W.closeYear(year.name)}
            className="mt-4 max-w-md"
          >
            <input type="hidden" name="year" value={year.id} />
            <PasswordField />
            <Tick name="sure">{W.yearSure}</Tick>
            <div>
              <SubmitButton variant="danger" pendingLabel={W.closing} className="max-sm:w-full">
                {W.closeYear(year.name)}
              </SubmitButton>
            </div>
          </ActionForm>
        )}
      </Card>
    </>
  );
}

/** The password, once more, before something that cannot be taken back. */
export function PasswordField() {
  return demoInstance() ? (
    <p className="text-[15px] text-muted">{W.passwordDemo}</p>
  ) : (
    <FormField name="password" label={W.password} required>
      <Input type="password" autoComplete="current-password" maxLength={200} />
    </FormField>
  );
}
