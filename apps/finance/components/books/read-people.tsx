"use client";

import { lastTwelveMonths, periodFrom } from "@corex/product/period";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import Link from "next/link";
import type * as React from "react";
import { Card, CardHead } from "@/components/card";
import {
  ContactCard,
  ContactFilters,
  ContactTable,
  kindFrom,
  type OpenBy,
} from "@/components/contacts-view";
import { Filters } from "@/components/filters";
import { numberLink } from "@/components/journal-table";
import { PageHeader } from "@/components/page-head";
import { PagesView } from "@/components/pages-view";
import { ReportTable } from "@/components/report-table";
import { NothingYet, type SaleRow, SalesTable } from "@/components/selling/sales-table";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { Tabs } from "@/components/tabs";
import { type Doc, openOf } from "@/lib/books/copy";
import type { OpenDoc, Side } from "@/lib/books/figures";
import { aboutOf, movesOf, waits } from "@/lib/books/journal";
import type { Lists } from "@/lib/books/lists";
import { billName, billState, invoiceState, type Look } from "@/lib/doc-state";
import { pageHref } from "@/lib/page-href";
import { pageFrom, pageOf } from "@/lib/pages";
import { statementSheets } from "@/lib/report/statement";
import { hasAnyRole, MANAGER } from "@/lib/roles";
import type { Show } from "@/lib/show";
import { words } from "@/words";
import { heardAt, type Open, params, useShow } from "./read-reports";
import { Reading } from "./reading";
import { WaitingList } from "./waiting-list";

const D = words.device.desk;
const { contacts: C, selling: S, buying: B, home: H, books: J } = words;
type PageProps = Open & { url: URL };
const isOffice = ({ me }: Lists) => hasAnyRole(me.roles, MANAGER);
const Books = ({ desk, lists }: Open) => `${D.booksCopied(heardAt(desk, lists))}.`;

const matches = (name: string, text: string) => name.toLowerCase().includes(text.toLowerCase());

/** What is open for each name, by currency. */
function openBy(list: readonly Pick<OpenDoc, "contact_id" | "currency" | "open_minor">[]): OpenBy {
  const open = new Map<string, Map<string, { minor: number; count: number }>>();
  for (const { contact_id, currency, open_minor } of list) {
    if (!contact_id) continue;
    const mine = open.get(contact_id) ?? new Map<string, { minor: number; count: number }>();
    const so = mine.get(currency) ?? { minor: 0, count: 0 };
    mine.set(currency, { minor: so.minor + open_minor, count: so.count + 1 });
    open.set(contact_id, mine);
  }
  return open;
}
/** The invoices that somebody who sells may see here. */
const mayOpen = ({ selling }: Lists) =>
  (selling?.open ?? []).map((o) => ({ ...o, contact_id: o.contact, open_minor: o.open }));

// Customers and suppliers -------------------------------------------------------------------------

export function DeviceContacts({ desk, lists, url }: PageProps) {
  const show = useShow(lists);
  const name = (url.searchParams.get("name") ?? "").trim().slice(0, 80);
  const kind = kindFrom(url.searchParams.get("kind") ?? undefined);
  const page = pageFrom(url.searchParams.get("page") ?? undefined);
  const found = lists.contacts.filter(
    (c) => matches(c.name, name) && (!kind || c.type === kind || c.type === "both"),
  );
  const table = (sides: OpenBy[]) => (
    <ContactTable
      list={pageOf(found, page)}
      sides={sides}
      show={show}
      foot={
        <PagesView
          show={show}
          label={C.title}
          page={page}
          total={found.length}
          hrefFor={pageHref("/counterparties", { name, kind })}
        />
      }
    />
  );
  return (
    <>
      <PageHeader
        title={C.title}
        description={
          isOffice(lists) ? Books({ desk, lists }) : `${D.copied(heardAt(desk, lists))}.`
        }
        actions={
          <Link href="/counterparties/new" className={buttonVariants({ variant: "accent" })}>
            {C.add}
          </Link>
        }
      />
      <ContactFilters name={name} kind={kind} />
      {found.length === 0 ? (
        <Card className="p-6">
          <h2 className="font-display text-[19px] font-bold">
            {name || kind ? C.noneHere : C.none}
          </h2>
        </Card>
      ) : isOffice(lists) ? (
        <Reading
          desk={desk}
          asked="open"
          read={({ has }) =>
            Promise.all([
              has.openOn(desk.today(), "customer"),
              has.openOn(desk.today(), "supplier"),
            ])
          }
        >
          {(open) => table(open.map(openBy))}
        </Reading>
      ) : (
        table([])
      )}
    </>
  );
}

export function DeviceContact({ desk, lists, url, id }: PageProps & { id: string }) {
  const show = useShow(lists);
  const office = isOffice(lists);
  const contact = lists.contacts.find((c) => c.id === id);
  // An old name that is not offered any more: only what was booked is here.
  const name = contact?.name ?? lists.others?.contacts.find(([c]) => c === id)?.[1];
  if (name === undefined)
    return (
      <NotHere title={C.title} back="/counterparties">
        {D.unknownContact}
      </NotHere>
    );
  const type = contact?.type ?? "both";
  const side: Side =
    type === "vendor" || (type === "both" && url.searchParams.get("side") === "supplier")
      ? "supplier"
      : "customer";
  const customer = side === "customer";
  const may = customer ? lists.me.sell : lists.me.buy;
  const facts: [string, React.ReactNode][] = contact
    ? [
        [C.phone, contact.phone],
        [C.email, contact.email],
        [C.address, contact.address],
        [C.taxNumber, contact.tax_number],
      ]
    : [];
  const card = (open: OpenBy) => (
    <ContactCard
      customer={customer}
      owes={[...(open.get(id) ?? [])].map(([currency, o]) => ({ currency, ...o }))}
      facts={facts}
      show={show}
    />
  );
  return (
    <>
      <PageHeader
        title={name}
        back={{ href: "/counterparties", label: C.title }}
        description={C.kinds[type]}
        sign={contact ? null : <State look="quiet">{C.hidden}</State>}
        actions={
          may && contact ? (
            <>
              <Link
                href={customer ? `/invoices/new?customer=${id}` : `/bills/new?supplier=${id}`}
                className={buttonVariants({ variant: "accent" })}
              >
                {customer ? C.newInvoice : C.newBill}
              </Link>
              {customer ? (
                <Link
                  href={`/invoices/pay?customer=${id}`}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  {S.receive}
                </Link>
              ) : null}
            </>
          ) : null
        }
      />
      {type === "both" && office ? (
        <Tabs
          label={C.side}
          here={`/counterparties/${id}?side=${side}`}
          tabs={(["customer", "supplier"] as const).map((s) => ({
            href: `/counterparties/${id}?side=${s}`,
            label: C.sides[s],
          }))}
        />
      ) : null}
      {office ? (
        <Statement desk={desk} lists={lists} url={url} show={show} side={side} who={{ id, name }}>
          {card}
        </Statement>
      ) : (
        card(customer && may ? openBy(mayOpen(lists)) : new Map())
      )}
    </>
  );
}

function Statement({
  desk,
  lists,
  url,
  show,
  side,
  who,
  children,
}: PageProps & {
  show: Show;
  side: Side;
  who: { id: string; name: string };
  children: (open: OpenBy) => React.ReactNode;
}) {
  const query = params(url) as Partial<Record<"from" | "to" | "currency" | "page", string>>;
  const path = `/counterparties/${who.id}`;
  const today = desk.today();
  const period = periodFrom(query, lastTwelveMonths(today));
  return (
    <Reading
      desk={desk}
      asked={path + url.search}
      read={async ({ has }) => {
        const [open, lines] = await Promise.all([
          has.openOn(today, side),
          has.contactStatement(who.id, period, side),
        ]);
        return { open: openBy(open), sheets: statementSheets(lines, who, side, period, show) };
      }}
    >
      {({ open, sheets }) => {
        const shown = sheets.find((s) => s.currency === query.currency) ?? sheets[0];
        return (
          <div className="flex flex-col gap-5">
            {children(open)}
            <div>
              <Filters label={C.period}>
                <input type="hidden" name="side" value={side} />
                <div className="flex w-44 flex-col gap-1.5">
                  <Label htmlFor="from">{C.from}</Label>
                  <Input id="from" name="from" type="date" defaultValue={period.from} />
                </div>
                <div className="flex w-44 flex-col gap-1.5">
                  <Label htmlFor="to">{C.to}</Label>
                  <Input id="to" name="to" type="date" defaultValue={period.to} />
                </div>
                {sheets.length > 1 ? (
                  <div className="flex w-32 flex-col gap-1.5">
                    <Label htmlFor="currency">{C.currency}</Label>
                    <Select id="currency" name="currency" defaultValue={shown?.currency}>
                      {sheets.map((s) => (
                        <option key={s.currency}>{s.currency}</option>
                      ))}
                    </Select>
                  </div>
                ) : null}
              </Filters>
              {shown ? (
                <ReportTable
                  sheet={shown.sheet}
                  show={show}
                  page={pageFrom(query.page)}
                  hrefFor={pageHref(path, { ...period, currency: shown.currency, side })}
                  foot={<p className="text-sm text-muted">{Books({ desk, lists })}</p>}
                />
              ) : (
                <Card className="p-6">
                  <h2 className="font-display text-[19px] font-bold">{C.statement}</h2>
                  <p className="mt-1 text-muted">{C.statementNone}</p>
                </Card>
              )}
            </div>
          </div>
        );
      }}
    </Reading>
  );
}

// Invoices and bills ------------------------------------------------------------------------------

const SHOWN = ["open", "overdue"] as const;

function stateOf(doc: Doc, today: string): { open: number; look: Look; label: string } {
  const bill = doc.kind === "bill";
  const open = (bill ? -1 : 1) * openOf(doc, "9999-12-31").minor;
  const status =
    doc.status === "void"
      ? "void"
      : open <= 0
        ? "paid"
        : open < (doc.total ?? 0)
          ? "partially_paid"
          : bill
            ? "booked"
            : "issued";
  const late = open > 0 && status !== "void" && doc.due !== null && doc.due < today;
  return { open: Math.max(open, 0), ...(bill ? billState : invoiceState)(status, late) };
}

export function DeviceDocuments({ desk, lists, url, side }: PageProps & { side: Side }) {
  const show = useShow(lists);
  const customer = side === "customer";
  const W = customer ? S : B;
  const path = customer ? "/invoices" : "/bills";
  const today = desk.today();
  const status = SHOWN.find((s) => s === url.searchParams.get("status"));
  const page = pageFrom(url.searchParams.get("page") ?? undefined);
  const mine = customer ? (["invoice", "quote", "payment"] as const) : (["bill"] as const);
  const table = (rows: SaleRow[]) =>
    rows.length === 0 ? (
      <NothingYet title={status ? S.noneHere : W.none} about="" />
    ) : (
      <SalesTable
        label={W.title}
        who={customer ? S.customer : B.supplier}
        dayLabel={S.due}
        amountLabels={[S.total, S.open]}
        rows={pageOf(rows, page)}
        foot={
          <PagesView
            show={show}
            label={W.title}
            page={page}
            total={rows.length}
            hrefFor={pageHref(path, { status })}
          />
        }
      />
    );
  const office = isOffice(lists);
  return (
    <>
      <PageHeader
        title={W.title}
        description={office ? Books({ desk, lists }) : D.openInvoices}
        actions={
          <>
            <Link href={`${path}/new`} className={buttonVariants({ variant: "accent" })}>
              {customer ? S.newInvoice : B.form.add}
            </Link>
            {customer ? (
              <>
                <Link
                  href="/invoices/quotes/new"
                  className={buttonVariants({ variant: "secondary" })}
                >
                  {S.form.quote}
                </Link>
                <Link href="/invoices/pay" className={buttonVariants({ variant: "secondary" })}>
                  {S.receive}
                </Link>
              </>
            ) : null}
          </>
        }
      />
      <div className="flex flex-col gap-5">
        {desk.waiting.some((w) => mine.some((k) => k === w.kind)) ? (
          <WaitingList desk={desk} kinds={mine} />
        ) : null}
        <div>
          {office ? (
            <Reading
              desk={desk}
              asked={side + url.search}
              read={async ({ has }) =>
                (await has.documents(side))
                  .filter((d) => d.kind !== "shop" && d.issued !== null)
                  .sort(
                    (a, b) =>
                      (b.issued ?? "").localeCompare(a.issued ?? "") ||
                      (b.number ?? "").localeCompare(a.number ?? "", "en", { numeric: true }) ||
                      a.id.localeCompare(b.id),
                  )
                  .flatMap((d): SaleRow[] => {
                    const { open, ...state } = stateOf(d, today);
                    if (status === "open" && open === 0) return [];
                    if (status === "overdue" && state.look !== "wrong") return [];
                    const due = d.due ? show.day(d.due) : "";
                    const total = show.money(d.total, d.currency ?? lists.main);
                    return [
                      {
                        id: d.id,
                        href: `${path}/${d.id}`,
                        name: customer ? (d.number ?? S.noNumber) : billName(d.number),
                        customer: has.nameOf(d.contact) ?? d.name ?? "",
                        day: due,
                        dayShort: open > 0 && due ? S.dueOn(due) : total,
                        amounts: [
                          total,
                          open > 0 ? show.money(open, d.currency ?? lists.main) : "",
                        ],
                        state,
                      },
                    ];
                  })
              }
            >
              {(rows) => (
                <>
                  <Filters label={S.filter}>
                    <div className="flex w-52 flex-col gap-1.5">
                      <Label htmlFor="status">{S.show}</Label>
                      <Select id="status" name="status" defaultValue={status ?? ""}>
                        <option value="">{S.everything}</option>
                        {SHOWN.map((s) => (
                          <option key={s} value={s}>
                            {W.choices[s]}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </Filters>
                  {table(rows)}
                </>
              )}
            </Reading>
          ) : (
            table(
              (lists.selling?.open ?? []).map((o) => {
                const due = o.due ? show.day(o.due) : "";
                return {
                  id: o.id,
                  href: `/invoices/${o.id}`,
                  name: o.name,
                  customer: lists.contacts.find((c) => c.id === o.contact)?.name ?? "",
                  day: due,
                  dayShort: due ? S.dueOn(due) : "",
                  amounts: ["", show.money(o.open, o.currency)],
                  state: invoiceState("issued", o.due !== "" && o.due < today),
                };
              }),
            )
          )}
        </div>
      </div>
    </>
  );
}

function NotHere({
  title,
  back,
  children,
}: {
  title: string;
  back: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <PageHeader title={title} back={{ href: back, label: title }} />
      <Card className="p-6">
        <p>{children}</p>
      </Card>
    </>
  );
}

/** What stands at the top of an invoice or bill, without its lines: those need the internet. */
function Facts({ rows }: { rows: [label: string, value: React.ReactNode][] }) {
  return (
    <Card>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-4 sm:px-6">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
const receive = (contact: string | null, id: string) => (
  <Link
    href={`/invoices/pay?customer=${contact ?? ""}&invoice=${id}`}
    className={buttonVariants({ variant: "accent" })}
  >
    {S.receive}
  </Link>
);

export function DeviceDocument({ desk, lists, id, side }: Open & { id: string; side: Side }) {
  const show = useShow(lists);
  const customer = side === "customer";
  const W = customer ? S : B;
  const path = customer ? "/invoices" : "/bills";
  const today = desk.today();
  const back = { href: path, label: W.title };
  const who = (contact: string | null, name: string | null) =>
    contact && name ? (
      <Link href={`/counterparties/${contact}`} className={numberLink}>
        {name}
      </Link>
    ) : (
      (name ?? "")
    );
  if (!isOffice(lists)) {
    const open = customer ? lists.selling?.open.find((o) => o.id === id) : undefined;
    if (!open)
      return (
        <NotHere title={W.title} back={path}>
          {customer ? D.unknownInvoice : D.unknownBill}
        </NotHere>
      );
    const late = open.due !== "" && open.due < today;
    const state = invoiceState("issued", late);
    return (
      <>
        <PageHeader
          title={S.invoice(open.name)}
          back={back}
          sign={<State look={state.look}>{state.label}</State>}
          actions={receive(open.contact, id)}
        />
        <Facts
          rows={[
            [
              S.customer,
              who(open.contact, lists.contacts.find((c) => c.id === open.contact)?.name ?? null),
            ],
            [S.due, open.due ? show.day(open.due) : ""],
            [S.open, show.money(open.open, open.currency)],
          ]}
        />
      </>
    );
  }
  return (
    <Reading
      desk={desk}
      asked={id}
      read={async ({ has, book }) => {
        const doc = (await has.documents(side)).find((d) => d.id === id);
        if (!doc?.issued) return null;
        const moves = (await movesOf(has, doc)).map((m) => ({
          ...m,
          what: m.entry ? aboutOf(m.entry, book) : J.kinds.other,
        }));
        return { doc, moves, name: has.nameOf(doc.contact) ?? doc.name };
      }}
    >
      {(found) => {
        if (!found)
          return (
            <NotHere title={W.title} back={path}>
              {customer ? D.unknownInvoice : D.unknownBill}
            </NotHere>
          );
        const { doc, moves, name } = found;
        const { open, look, label } = stateOf(doc, today);
        const currency = doc.currency ?? lists.main;
        return (
          <>
            <PageHeader
              title={customer ? S.invoice(doc.number ?? S.noNumber) : B.bill(billName(doc.number))}
              back={back}
              description={Books({ desk, lists })}
              sign={<State look={look}>{label}</State>}
              actions={customer && open > 0 ? receive(doc.contact, id) : null}
            />
            <div className="flex flex-col gap-5">
              <Facts
                rows={[
                  [customer ? S.customer : B.supplier, who(doc.contact, name)],
                  [S.due, doc.due ? show.day(doc.due) : ""],
                  [S.total, show.money(doc.total, currency)],
                  [S.open, show.money(open, currency)],
                ]}
              />
              <TableScroll label={D.history} head={<CardHead id="history" title={D.history} />}>
                <Table>
                  <thead>
                    <tr>
                      <Th>{J.date}</Th>
                      <Th>{J.what}</Th>
                      <Th numeric>{J.amount(currency)}</Th>
                      <Th numeric className="@max-xl:hidden">
                        {S.open}
                      </Th>
                    </tr>
                  </thead>
                  <tbody>
                    {moves.map((m, i) => (
                      <tr key={i}>
                        <Td className="whitespace-nowrap">{show.day(m.date)}</Td>
                        <Td className="py-0">
                          {waits(m) ? (
                            m.what
                          ) : (
                            <Link href={`/journal/${m.no}`} className={numberLink}>
                              {m.what}
                            </Link>
                          )}
                        </Td>
                        <Td numeric>{show.amount(m.minor, m.currency)}</Td>
                        <Td numeric className="@max-xl:hidden">
                          {show.amount(m.open, m.currency)}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableScroll>
            </div>
          </>
        );
      }}
    </Reading>
  );
}

// The start page and the accounts -----------------------------------------------------------------

/** The figures of the start page: what there is, who owes and whom the business owes. */
export function DeviceFigures({ desk, lists }: Open) {
  const show = useShow(lists);
  const today = desk.today();
  return (
    <Reading
      desk={desk}
      asked={today}
      read={async ({ has, book }) => {
        const [balances, owed, owing] = await Promise.all([
          has.balancesOn(today),
          has.openOn(today, "customer"),
          has.openOn(today, "supplier"),
        ]);
        const sum = (list: OpenDoc[]) => list.reduce((s, d) => s + d.open_base, 0);
        const late = (list: OpenDoc[]) => sum(list.filter((d) => d.late > 0));
        return {
          have: book.accounts
            .filter((a) => a.section === "money")
            .reduce((s, a) => s + (balances.get(a.id) ?? 0), 0),
          owed: [sum(owed), late(owed)] as const,
          owing: [sum(owing), late(owing)] as const,
        };
      }}
    >
      {({ have, owed, owing }) => (
        <Card>
          <dl className="grid divide-border max-sm:divide-y sm:grid-cols-3 sm:divide-x">
            {(
              [
                ["/reports/balance", H.have, have, null],
                ["/invoices?status=open", H.stillToCome, owed[0], owed[1]],
                ["/bills?status=open", H.youOwe, owing[0], owing[1]],
              ] as const
            ).map(([href, label, amount, late]) => (
              <div key={href} className="px-4 py-3.5 sm:px-6 sm:py-5">
                <dt className="text-[15px] text-muted">{label}</dt>
                <dd>
                  <Link
                    href={href}
                    className="inline-flex min-h-11 items-center font-display text-[24px] font-bold tabular-nums underline decoration-border-strong underline-offset-4 hover:text-primary hover:decoration-primary"
                  >
                    {show.money(amount, lists.main)}
                  </Link>
                  {late ? (
                    <span className="block text-sm text-danger">
                      {H.late(show.money(late, lists.main))}
                    </span>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
    </Reading>
  );
}

/** Every cash box, bank and mobile money with what the books say, and the way to its statement. */
export function DeviceAccounts({ desk, lists }: Open) {
  const show = useShow(lists);
  const today = desk.today();
  return (
    <Reading
      desk={desk}
      asked={today}
      read={({ has, book }) =>
        Promise.all(
          book.accounts
            .filter((a) => a.currency !== null)
            .map(async (a) => ({
              ...a,
              have: (await has.accountStatement(a.id, { from: today, to: today })).at(-1)?.balance,
            })),
        )
      }
    >
      {(accounts) => (
        <Card aria-labelledby="accounts" className="max-w-3xl">
          <CardHead id="accounts" title={D.accounts} line />
          <ul className="divide-y divide-border">
            {accounts.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/accounts/${a.id}`}
                  className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 px-4 py-2 transition-colors duration-100 hover:bg-surface sm:px-6"
                >
                  <span className="font-semibold text-primary">{a.name}</span>
                  <span className="font-semibold tabular-nums">
                    {show.money(a.have, a.currency ?? lists.main)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </Reading>
  );
}
