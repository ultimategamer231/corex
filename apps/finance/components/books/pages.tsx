"use client";

import { Button, buttonVariants } from "@corex/ui/components/button";
import { Label } from "@corex/ui/components/label";
import { withoutShared } from "@/components/labels/fields";
import { Select } from "@corex/ui/components/select";
import { Landmark } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { useMemo, useState } from "react";
import { CountForm } from "@/components/bank/count-form";
import { BillForm } from "@/components/buying/bill-form";
import { CARD, Card, CardHead } from "@/components/card";
import { ContactForm } from "@/components/contact-form";
import { THINGS } from "@/components/frame/add";
import { HoursForm } from "@/components/hours/form";
import { MoneyForm } from "@/components/money/money-form";
import { options } from "@/components/money/options";
import { PageHeader } from "@/components/page-head";
import { ReportsList } from "@/components/reports-list";
import { StockCountForm } from "@/components/stock/count-form";
import { PayForm } from "@/components/selling/pay-form";
import { SaleForm } from "@/components/selling/sale-form";
import { piecesOf } from "@/lib/bank/cash";
import type { Lists } from "@/lib/books/lists";
import type { WorkKind } from "@/lib/books/work";
import { newBill, newSale } from "@/lib/form-starts";
import { isPlaces, isReport, reportName } from "@/lib/report-request";
import { hasAnyRole, MANAGER } from "@/lib/roles";
import { showFor } from "@/lib/show";
import { words } from "@/words";
import type { Desk } from "./desk";
import { DevicePanel } from "./panel";
import {
  DeviceAccounts,
  DeviceContact,
  DeviceContacts,
  DeviceDocument,
  DeviceDocuments,
  DeviceFigures,
} from "./read-people";
import { behindAt, DeviceEntry, DeviceJournal, DeviceReport, heardAt } from "./read-reports";
import { WaitingList } from "./waiting-list";

const D = words.device.desk;
const { money: M, selling: S, buying: B, bank: K, contacts: C, reports: R, stock: T } = words;

/** What a list from an older version of the app does not have. */
const NO_LABELS = { projects: [], branches: [] };
type Open = { desk: Desk; lists: Lists };
type PageProps = Open & {
  url: URL;
  /** Of what is written in the form of this page. */
  id: string;
};
const idIn = (path: string, place: string) =>
  new RegExp(`^/${place}/([0-9a-f]{8}-[0-9a-f-]{27})$`).exec(path)?.[1];
/** Pages where somebody types: the next one never takes over what stands in the last one. */
export const isForm = (path: string) => /\/(new|pay|count)$/.test(path);
export type DeskPage = {
  title: string;
  /** Somebody may be typing here: the page is never taken away. */
  form?: boolean;
  body: React.ReactNode;
};

/** The page of the desk at an address of the app, or why it needs the internet. */
export function pageAt({ url, id, desk, lists }: PageProps): DeskPage {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const props = { url, id, desk, lists };
  const { sell, buy } = lists.me;
  const office = hasAnyRole(lists.me.roles, MANAGER);
  const count = /^\/accounts\/([0-9a-f-]{36})\/count$/.exec(path)?.[1];
  const box = lists.boxes.find((b) => b.id === count);
  if (path === "/") return { title: D.title, body: <Home desk={desk} lists={lists} /> };
  if (path === "/device")
    return {
      title: words.device.title,
      body: (
        <>
          <PageHeader title={words.device.title} description={words.device.about} />
          <DevicePanel
            owner={lists.me.roles.includes("owner")}
            saved={url.searchParams.get("saved") ?? undefined}
          />
        </>
      ),
    };
  if (path === "/transactions/new") {
    const type = url.searchParams.get("type");
    if (type === "income" || type === "expense") {
      const kind = type === "income" ? "in" : "out";
      return { title: M.forms[kind], form: true, body: <Money {...props} kind={kind} /> };
    }
  }
  if (path === "/counterparties/new")
    return {
      title: C.add,
      form: true,
      body: (
        <>
          <PageHeader title={C.add} back={HOME} />
          <ContactForm id={id} />
        </>
      ),
    };
  if (sell && lists.selling) {
    if (path === "/invoices/new")
      return { title: S.form.invoice, form: true, body: <Sale {...props} kind="invoice" /> };
    if (path === "/invoices/quotes/new")
      return { title: S.form.quote, form: true, body: <Sale {...props} kind="quote" /> };
    if (path === "/invoices/pay")
      return { title: S.pay.title, form: true, body: <Pay {...props} /> };
    if (path === "/invoices" || path === "/invoices/quotes")
      return { title: S.title, body: <DeviceDocuments {...props} side="customer" /> };
    const invoice = idIn(path, "invoices");
    if (invoice)
      return { title: S.title, body: <DeviceDocument {...props} id={invoice} side="customer" /> };
  }
  if (buy && lists.buying) {
    if (path === "/bills/new") return { title: B.form.add, form: true, body: <Bill {...props} /> };
    if (office && path === "/bills")
      return { title: B.title, body: <DeviceDocuments {...props} side="supplier" /> };
    const bill = idIn(path, "bills");
    if (office && bill)
      return { title: B.title, body: <DeviceDocument {...props} id={bill} side="supplier" /> };
    if (path === "/bills")
      return list(words.menu.pages.bills, D.bills, ["bill"], desk, [["/bills/new", B.form.add]]);
  }
  if (lists.hours && path === "/hours/new")
    return {
      title: words.hours.add,
      form: true,
      body: (
        <>
          <PageHeader title={words.hours.add} back={HOME} />
          <HoursForm
            id={id}
            people={lists.hours.people}
            projects={withoutShared(lists.labels ?? NO_LABELS).projects}
            today={desk.today()}
            start={{
              employee: "",
              date: desk.today(),
              time: "",
              project: "",
              billable: false,
              note: "",
            }}
          />
        </>
      ),
    };
  if (lists.hours && path === "/hours")
    return list(words.hours.title, D.hours, ["hours"], desk, [["/hours/new", words.hours.add]]);
  if (lists.me.stock && path === "/stock/counts/new")
    return {
      title: T.counts.add,
      form: true,
      body: (
        <>
          <PageHeader title={T.counts.add} description={T.counts.about} back={HOME} />
          <StockCountForm
            id={id}
            goods={lists.items.flatMap((i) =>
              i.tracked
                ? [{ id: i.id, name: i.name, code: i.code, unit: i.unit, quantity: i.left ?? 0 }]
                : [],
            )}
            country={lists.country}
            today={desk.today()}
          />
        </>
      ),
    };
  if (lists.me.stock && (path === "/stock" || path === "/stock/counts"))
    return list(T.title, D.goods, ["stock_count"], desk, [["/stock/counts/new", T.counts.add]]);
  if (path === "/transactions")
    return list(M.title, D.money, ["money", "count"], desk, [
      ["/transactions/new?type=income", M.forms.in],
      ["/transactions/new?type=expense", M.forms.out],
    ]);
  if (office && path === "/accounts")
    return { title: words.menu.pages.accounts, body: <Boxes desk={desk} lists={lists} /> };
  if (office && box) return { title: K.count, form: true, body: <Count {...props} box={box} /> };
  if (path === "/counterparties") return { title: C.title, body: <DeviceContacts {...props} /> };
  const contact = idIn(path, "counterparties");
  if (contact) return { title: C.title, body: <DeviceContact {...props} id={contact} /> };
  if (office) {
    const account = idIn(path, "accounts");
    if (account)
      return {
        title: R.names.account,
        body: <DeviceReport {...props} kind="account" account={account} />,
      };
    if (path === "/reports")
      return {
        title: R.title,
        body: (
          <>
            <PageHeader title={R.title} description={R.about} />
            <ReportsList
              kind={lists.kind ?? ""}
              hide={[
                "grants",
                ...(lists.labels?.projects.length ? [] : (["projects"] as const)),
                ...(lists.labels?.branches.length ? [] : (["branches"] as const)),
                ...(lists.items.some((i) => i.tracked) ? [] : (["stock"] as const)),
              ]}
            />
          </>
        ),
      };
    const [report = "", entries] = /^\/reports\/([a-z]+)(\/entries)?$/.exec(path)?.slice(1) ?? [];
    if (
      isReport(report) &&
      report !== "payroll" &&
      report !== "stock" &&
      report !== "grants" &&
      !isPlaces(report)
    ) {
      const body = entries ? (
        behindAt({ ...props, report })
      ) : (
        <DeviceReport {...props} kind={report} />
      );
      if (body) return { title: reportName(report, lists.kind ?? ""), body };
    }
    if (path === "/journal")
      return { title: words.books.journal, body: <DeviceJournal {...props} /> };
    const number = /^\/journal\/(\d{1,9})$/.exec(path)?.[1];
    if (number)
      return {
        title: words.books.journal,
        body: <DeviceEntry desk={desk} lists={lists} number={Number(number)} />,
      };
  }
  return { title: D.needs, body: <Needs path={path} /> };
}

const HOME = { href: "/", label: words.menu.pages.home };
const copied = (desk: Desk, lists: Lists) => D.copied(heardAt(desk, lists));

function list(
  title: string,
  about: string,
  kinds: WorkKind[],
  desk: Desk,
  actions: [href: string, label: string][],
): DeskPage {
  return {
    title,
    body: (
      <>
        <PageHeader
          title={title}
          description={about}
          actions={actions.map(([href, label], i) => (
            <Link
              key={href}
              href={href}
              className={buttonVariants({ variant: i === 0 ? "primary" : "secondary" })}
            >
              {label}
            </Link>
          ))}
        />
        <WaitingList desk={desk} kinds={kinds} empty={D.nothing} />
      </>
    ),
  };
}

function Home({ desk, lists }: Open) {
  const { sell, buy } = lists.me;
  const office = hasAnyRole(lists.me.roles, MANAGER);
  const may = {
    sell,
    buy,
    hours: Boolean(lists.hours),
    stock: (lists.me.stock ?? false) && lists.items.some((i) => i.tracked),
  };
  const things = THINGS.filter((t) => !t.office && (!t.right || may[t.right]));
  return (
    <>
      <PageHeader title={D.title} description={`${D.about} ${copied(desk, lists)}.`} />
      <nav aria-label={D.write}>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ...things,
            ...(office && lists.boxes.length > 0
              ? [{ href: "/accounts", label: K.count, icon: <Landmark /> }]
              : []),
          ].map((t) => (
            <li key={t.href}>
              <Link
                href={t.href}
                className="shadow-card flex min-h-[62px] items-center gap-3 rounded-xl border border-border bg-background px-3 py-2.5 leading-tight font-semibold transition-[border-color,transform] duration-150 hover:border-primary active:scale-[0.985] sm:px-4"
              >
                <span
                  aria-hidden="true"
                  className="grid size-[38px] shrink-0 place-items-center rounded-lg bg-tint text-primary [&_svg]:size-5"
                >
                  {t.icon}
                </span>
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-5 flex flex-col gap-5">
        {office ? <DeviceFigures desk={desk} lists={lists} /> : null}
        <WaitingList desk={desk} />
      </div>
    </>
  );
}

function people(lists: Lists, not: "customer" | "vendor") {
  return lists.contacts.filter((c) => c.type !== not).map(({ id, name }) => ({ id, name }));
}

function Money({ desk, lists, url, id, kind }: PageProps & { kind: "in" | "out" }) {
  const places = kind === "in" ? lists.places.filter((p) => !p.staff) : lists.places;
  const from = url.searchParams.get("from");
  const today = desk.today();
  return (
    <>
      <PageHeader title={M.forms[kind]} back={HOME} />
      <MoneyForm
        kind={kind}
        id={id}
        places={places}
        categories={kind === "in" ? lists.earned : lists.spent}
        taxes={lists.taxes.filter((t) => t.active)}
        labels={
          kind === "in" ? withoutShared(lists.labels ?? NO_LABELS) : (lists.labels ?? NO_LABELS)
        }
        people={people(lists, kind === "in" ? "vendor" : "customer")}
        main={lists.main}
        country={lists.country}
        today={today}
        maxMb={lists.maxMb}
        start={{
          account: places.find((p) => p.id === from)?.id ?? lists.usual,
          amount: "",
          parts: [{ account: "", amount: "", tax: "", taxAmount: "" }],
          person: "",
          date: today,
          memo: "",
          reference: "",
        }}
      />
    </>
  );
}

function Sale({ desk, lists, url, id, kind }: PageProps & { kind: "invoice" | "quote" }) {
  const { selling } = lists;
  if (!selling) return null;
  const { currencies, main, country, items, taxes } = lists;
  const form = {
    customers: people(lists, "vendor"),
    items,
    taxes,
    categories: selling.categories,
    currencies,
    main,
    country,
    rounding: selling.settings.tax_rounding,
    labels: withoutShared(lists.labels ?? NO_LABELS),
  };
  const basics = { today: desk.today(), selling: selling.settings, form };
  return (
    <>
      <PageHeader title={S.form[kind]} back={HOME} />
      <SaleForm
        {...form}
        kind={kind}
        id={id}
        start={newSale(basics, url.searchParams.get("customer") ?? undefined)}
      />
    </>
  );
}

function Bill({ desk, lists, url, id }: PageProps) {
  const { buying } = lists;
  if (!buying) return null;
  const { currencies, main, country, items, taxes, maxMb } = lists;
  const form = {
    suppliers: people(lists, "customer"),
    items,
    taxes,
    categories: buying.categories,
    currencies,
    main,
    country,
    rounding: buying.rounding,
    labels: lists.labels ?? NO_LABELS,
    goods: buying.goods,
    maxMb,
  };
  const start = newBill(
    { today: desk.today(), form },
    url.searchParams.get("supplier") ?? undefined,
  );
  return (
    <>
      <PageHeader title={B.form.add} back={HOME} />
      <BillForm {...form} id={id} start={start} />
    </>
  );
}

function Pay({ desk, lists, url, id }: PageProps) {
  const [chosen, setChosen] = useState(url.searchParams.get("customer") ?? "");
  const [customer, setCustomer] = useState(chosen);
  const who = lists.contacts.find((c) => c.id === customer);
  const today = desk.today();
  const invoice = url.searchParams.get("invoice") ?? undefined;
  if (!who)
    return (
      <>
        <PageHeader title={S.pay.title} description={S.pay.about} back={HOME} />
        <div className={`${CARD} flex max-w-xl flex-col gap-4 p-4 sm:p-6`}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="customer">{S.pay.chooseCustomer}</Label>
            <Select id="customer" value={chosen} onChange={(e) => setChosen(e.target.value)}>
              <option value="">{S.noCustomer}</option>
              {options(people(lists, "vendor"))}
            </Select>
          </div>
          <div>
            <Button disabled={!chosen} onClick={() => setCustomer(chosen)}>
              {S.pay.next}
            </Button>
          </div>
        </div>
      </>
    );
  const invoices = (lists.selling?.open ?? [])
    .filter((o) => o.contact === who.id)
    .sort((a, b) => a.due.localeCompare(b.due))
    .map((o) => ({ ...o, late: o.due !== "" && o.due < today }));
  const wanted = (invoices.find((i) => i.id === invoice) ?? invoices[0])?.currency ?? lists.main;
  const places = lists.places.filter((p) => !p.staff);
  const fits = places.filter((p) => p.currency === wanted);
  return (
    <>
      <PageHeader title={S.pay.title} description={who.name} back={HOME} />
      <PayForm
        id={id}
        customer={who.id}
        invoices={invoices}
        first={invoice}
        places={places}
        place={(fits.find((p) => p.id === lists.usual) ?? fits[0])?.id ?? lists.usual}
        main={lists.main}
        country={lists.country}
        today={today}
      />
    </>
  );
}

function Boxes({ desk, lists }: Open) {
  const show = useMemo(() => showFor(lists.country), [lists.country]);
  return (
    <>
      <PageHeader title={words.menu.pages.accounts} description={copied(desk, lists)} />
      <div className="mb-5">
        <DeviceAccounts desk={desk} lists={lists} />
      </div>
      <Card aria-labelledby="boxes" className="max-w-3xl">
        <CardHead id="boxes" title={D.countWhich} line />
        <ul className="divide-y divide-border">
          {lists.boxes.map((b) => (
            <li key={b.id}>
              <Link
                href={`/accounts/${b.id}/count`}
                className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 px-4 py-2 transition-colors duration-100 hover:bg-surface sm:px-6"
              >
                <span className="font-semibold text-primary">{b.name}</span>
                <span className="font-semibold tabular-nums">
                  {show.money(b.books, b.currency)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function Count({ desk, lists, id, box }: PageProps & { box: Lists["boxes"][number] }) {
  return (
    <>
      <PageHeader
        title={K.count}
        description={K.countAbout}
        back={{ href: "/accounts", label: words.menu.pages.accounts }}
      />
      <CountForm
        id={id}
        account={box.id}
        currency={box.currency}
        main={lists.main}
        country={lists.country}
        today={desk.today()}
        books={box.books}
        pieces={piecesOf(box.currency)}
      />
    </>
  );
}

const REASONS: [start: string, reason: keyof typeof D.needsAbout][] = [
  ["/payroll", "approve"],
  ["/reports/payroll", "payroll"],
  ["/reports/projects", "projects"],
  ["/reports/branches", "projects"],
  ["/reports/stock", "stock"],
  ["/stock", "stock"],
  ["/reports/things", "kept"],
  ["/reports/loans", "kept"],
  ["/owned", "kept"],
  ["/loans", "kept"],
  ["/closing", "closing"],
  ["/accounts", "bank"],
  ["/settings", "settings"],
  ["/journal/", "cancel"],
];
function Needs({ path }: { path: string }) {
  const reason = REASONS.find(([start]) => path.startsWith(start))?.[1] ?? "usual";
  return (
    <>
      <PageHeader title={D.needs} description={D.needsAbout[reason]} />
      <Link href="/" className={buttonVariants({ variant: "secondary" })}>
        {D.home}
      </Link>
    </>
  );
}
