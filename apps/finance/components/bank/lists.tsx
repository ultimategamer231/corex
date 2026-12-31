// The lists of the matching: what is open, what only the books have, what is matched, and what is finished.
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import Link from "next/link";
import type * as React from "react";
import { removeStatement } from "@/app/(app)/accounts/bank-actions";
import { ConfirmAction } from "@/components/action-form";
import { Card } from "@/components/card";
import { Pages } from "@/components/pages";
import { WriteLink } from "@/components/reads";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { ENTRY, entryName, loadSuggestions } from "@/lib/bank/data";
import type { AccountRow } from "@/lib/finance";
import { pageHref, readPage } from "@/lib/read-page";
import type { Show } from "@/lib/show";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";
import { Press, TakeSuggestion } from "./line-actions";

const W = words.bank;
type List = { db: FinanceDb; account: AccountRow; page: number; show: Show; path: string };
export const LINK =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2";

const Nothing = ({ children }: { children: string }) => (
  <Card className="p-6">
    <p>{children}</p>
  </Card>
);
/** Money that came in and went out: a minus as well, so the color says nothing alone. */
const Amount = ({ children }: { children: React.ReactNode }) => (
  <span className="font-semibold tabular-nums">{children}</span>
);

export async function OpenLines({ db, account, page, show, path }: List) {
  const {
    list,
    total,
    page: at,
  } = await readPage(page, (from, to) =>
    db
      .rpc("bank_open_lines", { p_account_id: account.id }, { count: "exact" })
      .eq("state", "open")
      .order("day")
      .order("n")
      .range(from, to),
  );
  if (total === 0) return <Nothing>{W.allMatched}</Nothing>;
  const suggestions = await loadSuggestions(
    db,
    account.id,
    list.map((l) => l.id),
    show,
    account.currency,
  );
  return (
    <TableScroll
      label={W.tabs.open}
      foot={<Pages label={W.tabs.open} page={at} total={total} hrefFor={pageHref(path, {})} />}
    >
      <Table>
        <thead className="@max-3xl:sr-only">
          <tr>
            <Th>{W.line}</Th>
            <Th numeric>{W.amount}</Th>
            <Th>{W.belongs}</Th>
            <Th>
              <span className="sr-only">{W.belongs}</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {list.map((l) => {
            const name = l.text || (l.reference ?? W.line);
            const about = `${name}, ${show.money(l.amount, account.currency)}`;
            const found = suggestions.get(l.id);
            return (
              // With little room, a line stands above what it belongs to.
              <tr
                key={l.id}
                className="@max-3xl:grid @max-3xl:grid-cols-[1fr_auto] @max-3xl:border-b @max-3xl:border-border @max-3xl:py-2 @max-3xl:before:hidden @max-3xl:after:hidden @max-3xl:last:border-b-0 @max-3xl:[&>td]:border-b-0 @max-3xl:[&>td]:py-1.5 @max-3xl:[&>td:first-child]:pl-4! @max-3xl:sm:[&>td:first-child]:pl-6! @max-3xl:[&>td:nth-child(2)]:pr-4! @max-3xl:sm:[&>td:nth-child(2)]:pr-6! @max-3xl:[&>td:nth-child(n+3)]:col-span-2 @max-3xl:[&>td:nth-child(n+3)]:pl-4! @max-3xl:sm:[&>td:nth-child(n+3)]:pl-6!"
              >
                <Td className="min-w-40">
                  <span className="block text-sm text-muted">{show.day(l.day)}</span>
                  <span className="break-words">{name}</span>
                </Td>
                <Td numeric>
                  <Amount>{show.money(l.amount, account.currency)}</Amount>
                </Td>
                <Td className="min-w-40">
                  {found ? (
                    <>
                      {found.sure ? null : (
                        <span className="block text-sm text-muted">{W.suggestion.unsure}</span>
                      )}
                      {found.text}
                    </>
                  ) : (
                    <span className="text-muted">{W.suggestion.none}</span>
                  )}
                </Td>
                <Td>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 whitespace-nowrap @3xl:flex-row-reverse @3xl:flex-nowrap @3xl:justify-start">
                    {found && found.kind !== "different" ? (
                      <TakeSuggestion
                        id={crypto.randomUUID()}
                        account={account.id}
                        line={l.id}
                        about={about}
                        suggestion={found}
                      />
                    ) : null}
                    <WriteLink
                      href={`${path}/${l.id}`}
                      className={
                        found?.kind === "entry"
                          ? LINK
                          : buttonVariants({ variant: "secondary", size: "sm" })
                      }
                    >
                      <span aria-hidden="true">
                        {found && found.kind !== "different" ? W.other : W.lookAt}
                      </span>
                      <span className="sr-only">{W.otherFor(about)}</span>
                    </WriteLink>
                  </div>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </TableScroll>
  );
}

/** Lines somebody left out since the last finished report. */
export async function LeftOutList({
  db,
  account,
  page,
  show,
  path,
  upTo,
}: List & { upTo: string | null }) {
  const {
    list,
    total,
    page: at,
  } = await readPage(page, (from, to) => {
    const all = db
      .rpc("bank_open_lines", { p_account_id: account.id }, { count: "exact" })
      .eq("state", "left_out");
    return (upTo ? all.gt("day", upTo) : all).order("day").order("n").range(from, to);
  });
  if (total === 0) return null;
  return (
    <TableScroll
      label={W.leftOutTitle}
      head={
        <h2 className="px-4 pt-4 font-display text-[17px] font-bold sm:px-6">{W.leftOutTitle}</h2>
      }
      foot={
        <Pages
          label={W.leftOutTitle}
          page={at}
          total={total}
          hrefFor={pageHref(path, {}, { name: "out" })}
        />
      }
    >
      <Table>
        <thead>
          <tr>
            <Th>{W.line}</Th>
            <Th className="@max-2xl:hidden">{W.reason}</Th>
            <Th numeric>{W.amount}</Th>
            <Th>
              <span className="sr-only">{W.takeIn}</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {list.map((l) => (
            <tr key={l.id}>
              <Td>
                <span className="block text-sm text-muted">{show.day(l.day)}</span>
                {l.text || l.reference}
                <span className="block text-sm text-muted @2xl:hidden">{l.reason}</span>
              </Td>
              <Td className="@max-2xl:hidden">{l.reason}</Td>
              <Td numeric>{show.money(l.amount, account.currency)}</Td>
              <Td className="text-right">
                <Press
                  action="takeIn"
                  fields={{ line: l.id }}
                  about={l.text}
                  className="ml-auto items-end"
                >
                  {W.takeIn}
                </Press>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </TableScroll>
  );
}

/** What stands in the books and not at the bank: cheques on their way, and mistakes. */
export async function BooksList({ db, account, page, show, path }: List) {
  const {
    list,
    total,
    page: at,
  } = await readPage(page, (from, to) =>
    db
      .rpc("bank_open_entries", { p_account_id: account.id }, { count: "exact" })
      .select(ENTRY)
      .order("entry_date")
      .order("entry_no")
      .order("line_no")
      .range(from, to),
  );
  if (total === 0) return <Nothing>{W.booksNone}</Nothing>;
  return (
    <>
      <p className="mb-4 max-w-[720px] text-[15px] text-muted">{W.booksAbout}</p>
      <TableScroll
        label={W.tabs.books}
        foot={
          <Pages
            label={W.tabs.books}
            page={at}
            total={total}
            hrefFor={pageHref(path, { show: "books" })}
          />
        }
      >
        <Table>
          <thead>
            <tr>
              <Th className="@max-xl:hidden">{W.date}</Th>
              <Th>{W.what}</Th>
              <Th numeric>{W.amount}</Th>
            </tr>
          </thead>
          <tbody>
            {list.map((e) => (
              <tr key={`${e.entry_id}-${e.line_no}`}>
                <Td className="whitespace-nowrap @max-xl:hidden">{show.day(e.entry_date)}</Td>
                <Td className="py-1">
                  <span className="block pt-1 text-sm text-muted @xl:hidden">
                    {show.day(e.entry_date)}
                  </span>
                  <Link href={`/journal/${e.entry_id}`} className={LINK}>
                    {entryName(e)}
                  </Link>
                  {e.twice ? (
                    <State look="wrong" className="mb-1 @2xl:ml-3">
                      {W.twice}
                    </State>
                  ) : null}
                </Td>
                <Td numeric>
                  <Amount>{show.money(e.amount, account.currency)}</Amount>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>
    </>
  );
}

export async function MatchedList({ db, account, page, show, path }: List) {
  const {
    list,
    total,
    page: at,
  } = await readPage(page, (from, to) =>
    db
      .from("bank_matches")
      .select(
        "id, report_id, bank_match_lines(line:statement_lines(id, day, amount_minor, text, reference)), bank_match_entries(entry_id, line:journal_lines(memo, entry:journal_entries(id, entry_date, memo, corrects_id)))",
        { count: "exact" },
      )
      .eq("account_id", account.id)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  if (total === 0) return <Nothing>{W.matchedNone}</Nothing>;
  return (
    <TableScroll
      label={W.tabs.matched}
      foot={
        <Pages
          label={W.tabs.matched}
          page={at}
          total={total}
          hrefFor={pageHref(path, { show: "matched" })}
        />
      }
    >
      <Table>
        <thead>
          <tr>
            <Th>{W.line}</Th>
            <Th className="@max-3xl:hidden">{W.belongs}</Th>
            <Th numeric>{W.amount}</Th>
            <Th>
              <span className="sr-only">{W.undo}</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {list.map((m) => {
            const lines = m.bank_match_lines.map((x) => x.line);
            const [first] = lines;
            const name = lines.map((l) => l.text || l.reference || W.line).join("; ");
            const entries = m.bank_match_entries.map((x) => ({
              id: x.entry_id,
              name: entryName({
                memo: x.line.memo ?? x.line.entry.memo,
                contact: null,
                cancels: x.line.entry.corrects_id !== null,
              }),
            }));
            const books = entries.length ? (
              entries.map((e, i) => (
                <Link key={`${e.id}-${i}`} href={`/journal/${e.id}`} className={`${LINK} mr-3`}>
                  {e.name}
                </Link>
              ))
            ) : (
              <span className="text-muted">{W.withoutBooks}</span>
            );
            return (
              <tr key={m.id}>
                <Td>
                  {first ? (
                    <span className="block text-sm text-muted">{show.day(first.day)}</span>
                  ) : null}
                  <span className="break-words">{name}</span>
                  <span className="block @3xl:hidden">{books}</span>
                </Td>
                <Td className="py-1 @max-3xl:hidden">{books}</Td>
                <Td numeric>
                  <Amount>
                    {show.money(
                      lines.reduce((s, l) => s + Number(l.amount_minor), 0),
                      account.currency,
                    )}
                  </Amount>
                </Td>
                <Td className="text-right">
                  {m.report_id ? (
                    <Link href={`/accounts/${account.id}/matched/${m.report_id}`} className={LINK}>
                      {W.inReport}
                    </Link>
                  ) : (
                    <Press
                      action="undoMatch"
                      fields={{ id: m.id }}
                      about={name}
                      className="ml-auto items-end"
                    >
                      {W.undo}
                    </Press>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </TableScroll>
  );
}

export async function ReportsList({
  db,
  account,
  page,
  show,
  path,
}: List & { upTo: string | null }) {
  const {
    list,
    total,
    page: at,
  } = await readPage(page, (from, to) =>
    db
      .from("bank_reports")
      .select("id, up_to, bank_minor, books_minor, finished_name, finished_at, taken_back_at", {
        count: "exact",
      })
      .eq("account_id", account.id)
      .order("finished_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  if (total === 0) return <Nothing>{W.reportsNone}</Nothing>;
  return (
    <TableScroll
      label={W.tabs.reports}
      foot={
        <Pages
          label={W.tabs.reports}
          page={at}
          total={total}
          hrefFor={pageHref(path, { show: "reports" })}
        />
      }
    >
      <Table>
        <thead>
          <tr>
            <Th>{W.finishDay}</Th>
            <Th className="@max-2xl:hidden">{W.by}</Th>
            <Th numeric>{W.atBank}</Th>
            <Th numeric className="@max-xl:hidden">
              {W.inBooks}
            </Th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id}>
              <Td className="py-1">
                <Link href={`/accounts/${account.id}/matched/${r.id}`} className={LINK}>
                  {show.day(r.up_to)}
                </Link>
                {r.taken_back_at ? (
                  <State look="quiet" className="ml-3">
                    {W.takenBack}
                  </State>
                ) : null}
              </Td>
              <Td className="@max-2xl:hidden">{r.finished_name}</Td>
              <Td numeric>{show.money(r.bank_minor, account.currency)}</Td>
              <Td numeric className="@max-xl:hidden">
                {show.money(r.books_minor, account.currency)}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </TableScroll>
  );
}

export async function FilesList({ db, account, page, show, path }: List) {
  const [{ list, total, page: at }, done] = await Promise.all([
    readPage(page, (from, to) =>
      db
        .from("statements")
        .select("id, source, file_name, from_day, to_day, lines, new_lines", { count: "exact" })
        .eq("account_id", account.id)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    db.rpc("matched_up_to", { p_account_id: account.id }).then(rows) as Promise<string | null>,
  ]);
  if (total === 0) return <Nothing>{W.filesNone}</Nothing>;
  return (
    <TableScroll
      label={W.tabs.files}
      foot={
        <Pages
          label={W.tabs.files}
          page={at}
          total={total}
          hrefFor={pageHref(path, { show: "files" })}
        />
      }
    >
      <Table>
        <thead>
          <tr>
            <Th>{W.file}</Th>
            <Th className="@max-2xl:hidden">{W.date}</Th>
            <Th numeric className="@max-xl:hidden">
              {W.lines}
            </Th>
            <Th numeric>{W.newLines}</Th>
            <Th>
              <span className="sr-only">{W.removeFile}</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {list.map((s) => {
            const name = s.file_name ?? W.fromConnection;
            const days = W.between(show.day(s.from_day), show.day(s.to_day));
            return (
              <tr key={s.id}>
                <Td className="break-words">
                  {name}
                  <span className="block text-sm text-muted @2xl:hidden">{days}</span>
                </Td>
                <Td className="@max-2xl:hidden">{days}</Td>
                <Td numeric className="@max-xl:hidden">
                  {show.count(s.lines)}
                </Td>
                <Td numeric>{show.count(s.new_lines)}</Td>
                <Td className="text-right">
                  {done && s.from_day <= done ? (
                    <span className="text-sm text-muted">{W.inReport}</span>
                  ) : (
                    <ConfirmAction
                      action={removeStatement}
                      fields={{ id: s.id }}
                      triggerLabel={
                        <>
                          {W.removeFile}
                          <span className="sr-only">{` ${name}`}</span>
                        </>
                      }
                      title={W.removeAsk(name)}
                      description={W.removeAbout}
                      confirmLabel={W.removeFile}
                    />
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </TableScroll>
  );
}
