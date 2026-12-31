import { DEMO_TOURS } from "@corex/core/demo-tours";
import { DemoBar } from "@corex/product/components/demo-bar";
import { SubscriptionNotice } from "@corex/product/components/subscription-notice";
import { quoteUrl } from "@corex/product/demo";
import { Opener } from "@corex/ui/components/opener";
import { cookies } from "next/headers";
import type * as React from "react";
import { Frame } from "@/components/frame/frame";
import { deviceSecret } from "@/lib/books/server";
import { KnownRates } from "@/components/money/rate-field";
import { getBusiness, getRates } from "@/lib/business";
import { demoInstance } from "@/lib/demo";
import { mayWriteHours } from "@/lib/hours-access";
import { loadWaitingWork } from "@/lib/home";
import { getSettings } from "@/lib/org";
import { hasAnyRole, isReader, OWNER, roleLabel } from "@/lib/roles";
import { mayBuy } from "@/lib/buying";
import { maySell } from "@/lib/selling";
import { mayKeepStock } from "@/lib/stock-access";
import { hiddenParts } from "@/lib/parts";
import { getSession } from "@/lib/session";
import { menuFor, type Waiting } from "@/lib/shell";
import { canSwitch, FOLD_COOKIE, VIEW_COOKIE, viewCookie, viewFor } from "@/lib/view";
import { words } from "@/words";
import { enterDemo, signOut } from "../(auth)/actions";
import { searchAll } from "./search-actions";
import { syncOutbox } from "./sync-actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { member } = await getSession();
  const { roles } = member;
  const [settings, store, , rates] = await Promise.all([
    getSettings(),
    cookies(),
    getBusiness(),
    getRates(),
  ]);
  const view = viewFor(roles, store.get(VIEW_COOKIE)?.value);
  const demo = demoInstance();
  const account = demo?.accounts.find((a) => roles.includes(a.role));

  const isOwner = roles.includes("owner");
  let waiting: Waiting = {};
  if (canSwitch(roles)) {
    const work = await loadWaitingWork();
    const drafts = work.payrolls.filter((p) => p.status === "draft").length;
    waiting = {
      money: {
        count: work.approves ? work.expenses.others : 0,
        label: words.menu.waiting.expenses,
      },
      invoices:
        work.messages > 0
          ? { count: work.messages, label: words.menu.waiting.messages }
          : { count: work.late.count, label: words.menu.waiting.overdue, wrong: true },
      bills: { count: work.bills.late, label: words.menu.waiting.bills, wrong: true },
      taxes: {
        count:
          (work.tax?.over ? 1 : 0) +
          (work.tax?.unpaid.length ?? 0) +
          (work.kept_tax.late > 0 ? 1 : 0),
        label: words.menu.waiting.taxes,
      },
      closing: {
        count: isOwner
          ? (work.closing?.requests.length ?? 0) + (work.closing?.entries ?? 0)
          : work.closing?.next
            ? 1
            : 0,
        label: isOwner ? words.menu.waiting.answers : words.menu.waiting.closing,
      },
      paying: work.approves
        ? { count: work.runs.waiting, label: words.menu.waiting.payrolls }
        : { count: work.runs.returned, label: words.menu.waiting.returned },
      hours: { count: work.hours, label: words.menu.waiting.hours },
      stock: { count: work.stock?.low ?? 0, label: words.menu.waiting.stock },
      loans: { count: work.loans.late, label: words.menu.waiting.loans, wrong: true },
      grants: { count: work.grants.late, label: words.menu.waiting.grants, wrong: true },
      payroll: {
        count: hasAnyRole(roles, OWNER) ? drafts : 0,
        label: words.menu.waiting.payrolls,
      },
    };
  }
  const [sell, buy, hidden, hours, stock] = await Promise.all([
    maySell(),
    mayBuy(),
    hiddenParts(),
    mayWriteHours(),
    mayKeepStock(),
  ]);
  const menu = (of: "owner" | "accountant" | "staff") =>
    menuFor(of, roles, waiting, { sell, buy, hidden, hours, stock });
  return (
    <>
      <Opener style="work" />
      <Frame
        me={{ id: member.userId, name: member.displayName, roles }}
        sync={syncOutbox}
        keepsBooks={(await deviceSecret()) !== null}
        signOut={signOut}
        search={searchAll}
        org={{ name: settings.orgName, place: settings.address }}
        user={{ name: member.displayName, role: roleLabel(roles), reads: isReader(roles) }}
        view={view}
        menus={
          canSwitch(roles)
            ? { owner: menu("owner"), accountant: menu("accountant") }
            : view === "accountant"
              ? { accountant: menu("accountant") }
              : { staff: menu("staff") }
        }
        viewCookies={{
          owner: viewCookie(roles, "owner"),
          accountant: viewCookie(roles, "accountant"),
        }}
        folded={store.get(FOLD_COOKIE)?.value === "folded"}
        banner={
          demo && account ? (
            <DemoBar
              demo={demo.name}
              orgName={demo.orgName}
              accounts={demo.accounts.map(({ slug, label, name }) => ({ slug, label, name }))}
              current={account.slug}
              stops={DEMO_TOURS[demo.name][account.slug] ?? []}
              quoteUrl={quoteUrl(demo)}
              enter={enterDemo}
            />
          ) : (
            <SubscriptionNotice isAdmin={hasAnyRole(roles, OWNER)} orgName={settings.orgName} />
          )
        }
      >
        <KnownRates rates={rates}>{children}</KnownRates>
      </Frame>
    </>
  );
}
