"use client";

import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import type * as React from "react";
import { useMemo } from "react";
import { Card } from "@/components/card";
import { Filters } from "@/components/filters";
import { EntryView } from "@/components/journal-entry";
import { JournalTable } from "@/components/journal-table";
import { PageHeader } from "@/components/page-head";
import { PagesView } from "@/components/pages-view";
import { BehindTable } from "@/components/report-behind";
import { ReportChoices } from "@/components/report-choices";
import { ReportTable } from "@/components/report-table";
import { TableScroll } from "@/components/table";
import { entryFrom, entryNumber, monthOfJournal, pageOfEntry, waits } from "@/lib/books/journal";
import type { Lists } from "@/lib/books/lists";
import type { Books } from "@/lib/books/shelf";
import { pageHref } from "@/lib/page-href";
import { pageFrom, pageOf } from "@/lib/pages";
import { buildSheet } from "@/lib/reports";
import { type BehindRequest, behindHead, OPENS, readBehind } from "@/lib/report/behind-request";
import {
  CHOICES,
  choicesOf,
  isReport,
  type ReportKind,
  type ReportParams,
  type ReportRequest,
  readRequest,
  reportHint,
  reportName,
  type PlaceKind,
} from "@/lib/report-request";
import { showFor } from "@/lib/show";
import { words } from "@/words";
import type { Desk } from "./desk";
import { Reading } from "./reading";

const W = words.reports;
const J = words.books;
const D = words.device.desk;

export type Open = { desk: Desk; lists: Lists };
export const useShow = ({ country }: Lists) => useMemo(() => showFor(country), [country]);
export const params = (url: URL): ReportParams => Object.fromEntries(url.searchParams);

/** The last contact, in the time of the business: "30 Dec, 14:05". */
export const heardAt = ({ file }: Desk, { timezone }: Lists) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(file?.heard ?? 0));

/** How the server and this device ask for the same report. */
const about = ({ book: { business } }: Books, lists: Lists) => ({
  main_currency: business.currency,
  kind: lists.kind ?? business.kind,
  year_first_month: business.first_month,
  report_basis: business.basis,
});

/** What of this device is in the figures, and what is not yet. */
function Counted({ waits: n, request }: { waits: number; request: ReportRequest }) {
  if (n === 0) return null;
  const paid = CHOICES[request.kind].basis && request.basis === "paid";
  return (
    <p className="text-sm text-muted">
      {request.kind === "tax" ? D.countedLater(n) : D.counted(n)}
      {paid ? ` ${D.countedPaid}` : ""}
    </p>
  );
}

/** A report from the copy: the same code as on the server, with the figures of this device (FIN-39). */
export function DeviceReport({
  desk,
  lists,
  url,
  kind,
  account,
}: Open & {
  url: URL;
  kind: Exclude<ReportKind, "payroll" | "stock" | "grants" | PlaceKind>;
  /** Chosen by the address of the page. */
  account?: string;
}) {
  const show = useShow(lists);
  const query = params(url);
  if (account && !query.account) query.account = account;
  const path = `/reports/${kind}`;
  return (
    <>
      <PageHeader
        title={reportName(kind, lists.kind ?? "")}
        back={{ href: "/reports", label: W.title }}
        description={`${reportHint(kind, lists.kind ?? "")}. ${D.booksCopied(heardAt(desk, lists))}.`}
      />
      <Reading
        desk={desk}
        asked={path + JSON.stringify(query)}
        read={async (books) => {
          const { has, book } = books;
          const business = about(books, lists);
          const request = readRequest(kind, query, desk.today(), business);
          const all = CHOICES[kind];
          const [sheet, yearEnd] = await Promise.all([
            buildSheet({ source: has, request, business, show }),
            all.yearEnd
              ? has
                  .yearEndAmounts({ from: "0001-01-01", to: "9999-12-31" })
                  .then((found) => found.size > 0)
              : false,
          ]);
          const accounts =
            all.account === "own"
              ? book.accounts.filter((a) => a.currency !== null)
              : all.account === "any"
                ? book.accounts.map((a) => ({ id: a.id, name: W.ledgerOf(a.code, a.name) }))
                : [];
          return { sheet, request, yearEnd, accounts };
        }}
      >
        {({ sheet, request, yearEnd, accounts }, { waits: n }) => (
          <>
            <ReportChoices request={request} accounts={accounts} yearEnd={yearEnd} />
            {sheet ? (
              <ReportTable
                sheet={sheet}
                show={show}
                heading={reportName(kind, lists.kind ?? "")}
                hrefFor={pageHref(path, choicesOf(request))}
                page={pageFrom(query.page)}
                day={CHOICES[kind].of === "day"}
                foot={n > 0 ? <Counted waits={n} request={request} /> : null}
              />
            ) : (
              <Card className="p-6">
                <p className="text-muted">{W.accountMissing}</p>
              </Card>
            )}
          </>
        )}
      </Reading>
    </>
  );
}

const sumOf = (list: readonly { amount: number }[]) => list.reduce((s, e) => s + e.amount, 0);

/** What a figure is about, from the lists of this device. */
async function nameOfBehind(
  { has, book }: Books,
  lists: Lists,
  report: ReportKind,
  id: string | null,
): Promise<string | null> {
  if (report === "customers") return id ? has.nameOf(id) : W.noName;
  if (report === "products")
    return id
      ? ([...lists.items.map((i) => [i.id, i.name] as const), ...(lists.others?.items ?? [])].find(
          ([item]) => item === id,
        )?.[1] ?? null)
      : W.noProduct;
  if (!id) return null;
  if (report === "owed" || report === "owing") {
    const doc = (await has.documents()).find((d) => d.id === id);
    if (!doc) return null;
    if (doc.kind === "shop") return W.shopCredit;
    return `${report === "owed" ? W.invoice : W.bill} ${doc.number ?? ""}`.trim();
  }
  const account = book.accounts.find((a) => a.id === id);
  const names: Record<string, string> = report === "cash" ? W.cashNames : {};
  return account ? (names[account.key ?? ""] ?? account.name) : null;
}

function DeviceBehind({
  desk,
  lists,
  url,
  report,
  request,
}: Open & { url: URL; report: ReportKind; request: BehindRequest }) {
  const show = useShow(lists);
  const query = params(url);
  return (
    <Reading
      desk={desk}
      asked={url.pathname + url.search}
      read={async (books) => {
        const { has, book } = books;
        const { id, period, basis, part } = request;
        const [list, name, entries] = await Promise.all([
          has.entriesBehind(OPENS[report] ?? "", id, period, basis, part),
          nameOfBehind(books, lists, report, id),
          has.entries(period),
        ]);
        const byNo = new Map(entries.map((e) => [e.no, e]));
        const rows = list.map((e) => {
          const entry = byNo.get(e.entry);
          const wait = waits({ no: e.entry });
          return {
            ...e,
            key: String(e.entry),
            number: wait ? null : e.entry,
            href: wait ? "/device" : ((entry && pageOfEntry(entry, book)) ?? `/journal/${e.entry}`),
          };
        });
        return { rows, name };
      }}
    >
      {({ rows, name }) => (
        <>
          <PageHeader
            title={name ?? W.behind}
            {...behindHead(report, request, { currency: lists.main, kind: lists.kind ?? "" }, show)}
          />
          <BehindTable
            list={pageOf(rows, pageFrom(query.page))}
            sum={sumOf(rows)}
            currency={lists.main}
            show={show}
            page={pageFrom(query.page)}
            total={rows.length}
            hrefFor={pageHref(url.pathname, { ...query, page: undefined })}
          />
        </>
      )}
    </Reading>
  );
}

/** What makes one figure of a report, or null when the address names none (FIN-30). */
export function behindAt(props: Open & { url: URL; report: string }): React.ReactNode {
  const { report, url } = props;
  const request = readBehind(report, params(url));
  return request && isReport(report) && OPENS[report] ? (
    <DeviceBehind {...props} report={report} request={request} />
  ) : null;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The journal, one month at a time: only that month has to be unlocked. */
export function DeviceJournal({ desk, lists, url }: Open & { url: URL }) {
  const show = useShow(lists);
  const asked = url.searchParams.get("month") ?? "";
  const page = pageFrom(url.searchParams.get("page") ?? undefined);
  return (
    <>
      <PageHeader
        title={J.journal}
        description={`${J.journalAbout} ${D.booksCopied(heardAt(desk, lists))}.`}
      />
      <Reading
        desk={desk}
        asked={asked + page}
        read={async ({ has, book }) => {
          const month = MONTH.test(asked)
            ? asked
            : (book.months.at(-1) ?? desk.today().slice(0, 7));
          const all = await monthOfJournal(has, month);
          return {
            month,
            total: all.length,
            entries: pageOf(all, page).map((e) => entryFrom(e, book, has)),
          };
        }}
      >
        {({ month, entries, total }) => (
          <>
            <Filters label={J.show}>
              <div className="flex w-52 flex-col gap-1.5">
                <Label htmlFor="month">{J.month}</Label>
                <Input id="month" name="month" type="month" defaultValue={month} />
              </div>
            </Filters>
            {entries.length === 0 ? (
              <Card className="p-6 text-muted">{J.journalNoneHere}</Card>
            ) : (
              <TableScroll
                label={J.journal}
                foot={
                  <PagesView
                    show={show}
                    label={J.journal}
                    page={page}
                    total={total}
                    hrefFor={pageHref("/journal", { month })}
                  />
                }
              >
                <JournalTable entries={entries} currency={lists.main} show={show} year />
              </TableScroll>
            )}
          </>
        )}
      </Reading>
    </>
  );
}

export function DeviceEntry({ desk, lists, number }: Open & { number: number }) {
  const show = useShow(lists);
  return (
    <Reading
      desk={desk}
      asked={String(number)}
      read={async ({ has, book }) => {
        const found = await entryNumber(has, book, number);
        return found && entryFrom(found, book, has);
      }}
    >
      {(entry) =>
        entry ? (
          <EntryView entry={entry} currency={lists.main} show={show} />
        ) : (
          <>
            <PageHeader
              title={J.entry(String(number))}
              back={{ href: "/journal", label: J.back }}
            />
            <Card className="p-6">
              <p>{D.unknownEntry}</p>
            </Card>
          </>
        )
      }
    </Reading>
  );
}
