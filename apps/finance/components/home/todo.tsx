import { buttonVariants } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import {
  Banknote,
  BellRing,
  Boxes,
  CircleAlert,
  Clock,
  Coins,
  FileText,
  HandCoins,
  HandHeart,
  Landmark,
  Lock,
  LockOpen,
  MailWarning,
  MessageSquareText,
  Percent,
  ReceiptText,
  Repeat,
  Send,
  ShieldCheck,
  Smartphone,
  Store,
  Truck,
  WalletMinimal,
} from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { Card, CardHead } from "@/components/card";
import { momentText, monthHref } from "@/lib/closing";
import type { WaitingWork } from "@/lib/home";
import type { Show } from "@/lib/show";
import { periodName } from "@/lib/taxes";
import { words } from "@/words";
import { Ten } from "./ten";

const W = words.home;
const P = words.paying.home;

type Thing = {
  key: string;
  href: string;
  title: string;
  about: string;
  icon: React.ReactNode;
  wrong?: boolean;
};

/** What waits, the most pressing first. */
function thingsFor(
  work: WaitingWork,
  owner: boolean,
  /** The Owner in person: an Admin does not open a month. */
  head: boolean,
  openUntil: string,
  currency: string,
  show: Show,
  today: string,
  approves: boolean,
): Thing[] {
  const things: Thing[] = [];
  const weekAgo = new Date(Date.parse(today) - 7 * 86_400_000).toISOString().slice(0, 10);
  for (const run of work.payrolls) {
    // Only the owner approves a payroll; the accountant prepares and pays it.
    if (run.status === "draft" && !owner) continue;
    const month = show.month(run.month);
    things.push({
      key: run.id,
      href: `/payroll/runs/${run.id}`,
      title: run.status === "draft" ? W.approvePayroll(month) : W.payPayroll(month),
      about: run.status === "draft" ? W.people(run.people) : W.payPayrollAbout,
      icon: <WalletMinimal />,
    });
  }
  if (work.late.count > 0)
    things.unshift({
      key: "late",
      href: "/invoices?status=overdue",
      title: W.lateInvoices(work.late.count),
      about: W.lateAbout(show.money(work.late.base, currency)),
      icon: <CircleAlert />,
      wrong: true,
    });
  if (work.bills.late > 0)
    things.push({
      key: "late-bills",
      href: "/bills?status=overdue",
      title: W.lateBills(work.bills.late),
      about: W.lateBillsAbout(show.money(work.bills.late_base, currency)),
      icon: <CircleAlert />,
      wrong: true,
    });
  if (work.failed > 0)
    things.push({
      key: "failed",
      href: "/invoices/reminders#sent",
      title: W.failed(work.failed),
      about: W.failedAbout,
      icon: <MailWarning />,
      wrong: true,
    });
  if (work.stuck > 0)
    things.push({
      key: "stuck",
      href: "/invoices/repeating?state=stuck",
      title: W.stuck(work.stuck),
      about: W.stuckAbout,
      icon: <Repeat />,
      wrong: true,
    });
  if (work.tax?.over) {
    const { from, to, due } = work.tax;
    things.push({
      key: "tax",
      href: "/taxes",
      title: W.taxFile(periodName(from, to, show)),
      about: due ? W.taxFileBy(show.day(due)) : W.taxFileAbout,
      icon: <Percent />,
      wrong: due !== null && due < today,
    });
  }
  for (const r of work.tax?.unpaid ?? [])
    things.push({
      key: r.id,
      href: `/taxes/${r.id}`,
      title: W.taxPay(periodName(r.from, r.to, show)),
      about: W.taxPayAbout(show.money(r.open, r.currency), r.due ? show.day(r.due) : null),
      icon: <Percent />,
      wrong: r.due !== null && r.due < today,
    });
  const { payroll_dues: dues } = work;
  if (dues.late > 0 || dues.soon > 0) {
    const late = dues.late > 0;
    things.push({
      key: "payroll-dues",
      href: "/payroll/due",
      title: late ? W.lateDues : W.soonDues,
      about: W.duesAbout(show.money(late ? dues.late_base : dues.soon_base, currency)),
      icon: <WalletMinimal />,
      wrong: late,
    });
  }
  const { kept_tax: kept, expenses } = work;
  if (kept.late > 0 || kept.soon > 0) {
    const late = kept.late > 0;
    things.push({
      key: "kept-tax",
      href: "/taxes/kept",
      title: late ? W.lateKept : W.soonKept,
      about: W.keptAbout(show.money(late ? kept.late_base : kept.soon_base, currency)),
      icon: <Percent />,
      wrong: late,
    });
  }
  if (expenses.others > 0 && approves)
    things.unshift({
      key: "expenses",
      href: "/transactions/waiting",
      title: words.approvals.notice(expenses.others),
      about: W.expensesAbout,
      icon: <ShieldCheck />,
    });
  if (work.tax && work.tax.changes > 0)
    things.push({
      key: "tax-changes",
      href: "/taxes#changes",
      title: W.taxChanged(work.tax.changes),
      about: W.taxChangedAbout,
      icon: <Percent />,
    });
  if (work.bills.soon > 0)
    things.push({
      key: "soon-bills",
      href: "/bills?status=soon",
      title: W.soonBills(work.bills.soon),
      about: W.soonBillsAbout(show.money(work.bills.soon_base, currency)),
      icon: <ReceiptText />,
    });
  if (work.days > 0)
    things.push({
      key: "days",
      href: "/day-totals",
      title: W.days(work.days),
      about: W.daysAbout,
      icon: <Store />,
    });
  for (const a of work.bank)
    things.push({
      key: `bank-${a.id}`,
      href: `/accounts/${a.id}/match`,
      title: W.bankLines(a.lines, a.name),
      about: W.bankLinesAbout,
      icon: <Landmark />,
    });
  for (const a of work.count)
    things.push({
      key: `count-${a.id}`,
      href: `/accounts/${a.id}/count`,
      title: W.countCash(a.name),
      about: W.countCashAbout(a.since ? show.day(a.since) : ""),
      icon: <Banknote />,
    });
  if (work.reminders > 0)
    things.push({
      key: "reminders",
      href: "/invoices/reminders",
      title: W.remind(work.reminders),
      about: W.remindAbout,
      icon: <BellRing />,
    });
  if (work.messages > 0)
    things.push({
      key: "messages",
      href: "/invoices?status=said",
      title: W.saidPaid(work.messages),
      about: W.saidPaidAbout,
      icon: <MessageSquareText />,
    });
  const { waiting, returned, approved } = work.runs;
  // Whoever may approve sees what waits for them; the others see what comes back.
  if (waiting > 0 && approves)
    things.unshift({
      key: "runs-waiting",
      href: "/paying?state=waiting",
      title: P.approve(waiting),
      about: P.approveAbout,
      icon: <Send />,
    });
  if (returned > 0)
    things.push({
      key: "runs-returned",
      href: "/paying?state=returned",
      title: P.returned(returned),
      about: P.returnedAbout,
      icon: <Send />,
    });
  if (approved > 0)
    things.push({
      key: "runs-approved",
      href: "/paying?state=approved",
      title: P.pay(approved),
      about: P.payAbout,
      icon: <Send />,
    });
  const { stock } = work;
  if (stock && stock.below > 0)
    things.push({
      key: "goods-below",
      href: "/stock?show=below",
      title: W.goodsBelow(stock.below),
      about: W.goodsBelowAbout,
      icon: <Boxes />,
    });
  if (stock && stock.late > 0)
    things.push({
      key: "orders-late",
      href: "/stock/deliveries",
      title: W.ordersLate(stock.late),
      about: W.ordersLateAbout,
      icon: <Truck />,
    });
  if (stock && stock.low > 0)
    things.push({
      key: "goods-low",
      href: "/stock?show=low",
      title: W.goodsLow(stock.low),
      about: W.goodsLowAbout,
      icon: <Boxes />,
    });
  if (stock && stock.unbilled > 0)
    things.push({
      key: "goods-unbilled",
      href: "/stock/deliveries",
      title: W.goodsUnbilled(stock.unbilled),
      about: W.goodsUnbilledAbout,
      icon: <Truck />,
    });
  const { loans } = work;
  if (loans.late > 0)
    things.push({
      key: "loans-late",
      href: "/loans",
      title: W.lateLoans(loans.late),
      about: W.loansAbout(show.money(loans.late_base, currency)),
      icon: <HandCoins />,
      wrong: true,
    });
  if (loans.soon > 0)
    things.push({
      key: "loans-soon",
      href: "/loans",
      title: W.soonLoans(loans.soon),
      about: W.loansAbout(show.money(loans.soon_base, currency)),
      icon: <HandCoins />,
    });
  const { grants } = work;
  if (grants.short > 0)
    things.push({
      key: "grants-short",
      href: "/grants/money",
      title: W.grantsShort(show.money(grants.short, currency)),
      about: W.grantsShortAbout,
      icon: <HandHeart />,
      wrong: true,
    });
  if (grants.report > 0)
    things.push({
      key: "grant-reports",
      href: "/grants",
      title: W.grantReports(grants.report),
      about: W.grantReportsAbout,
      icon: <HandHeart />,
      wrong: grants.late > 0,
    });
  if (grants.ending > 0)
    things.push({
      key: "grants-ending",
      href: "/grants",
      title: W.grantsEnding(grants.ending),
      about: W.grantsEndingAbout,
      icon: <HandHeart />,
    });
  if (work.hours > 0)
    things.push({
      key: "hours",
      href: "/hours?show=waiting",
      title: W.hours(work.hours),
      about: W.hoursAbout,
      icon: <Clock />,
    });
  if (work.payees > 0)
    things.push({
      key: "payees",
      href: "/paying/details",
      title: P.payees(work.payees),
      about: P.payeesAbout,
      icon: <ShieldCheck />,
    });
  if (work.pay_details > 0)
    things.push({
      key: "pay-details",
      href: "/settings/pay",
      title: W.payDetails(work.pay_details),
      about: W.payDetailsAbout,
      icon: <ShieldCheck />,
    });
  const [month] = work.values;
  if (month)
    things.push({
      key: "rate",
      href: "/accounts",
      title: W.rateOf(show.month(month)),
      about: W.rateAbout,
      icon: <Coins />,
    });
  if (work.staff.since && work.staff.since < weekAgo)
    things.push({
      key: "staff",
      href: "/accounts#staff-money",
      title: W.staffHold(work.staff.people),
      about: W.staffHoldAbout(
        show.money(work.staff.base, currency),
        show.shortDay(work.staff.since),
      ),
      icon: <HandCoins />,
    });
  if (work.closing?.next)
    things.push({
      key: "close",
      href: monthHref(work.closing.next),
      title: W.closeMonth(show.month(work.closing.next)),
      about: W.closeMonthAbout,
      icon: <Lock />,
    });
  if (work.drafts > 0)
    things.push({
      key: "drafts",
      href: "/invoices?status=draft",
      title: W.drafts(work.drafts),
      about: W.draftsAbout,
      icon: <FileText />,
    });
  if (work.bill_drafts > 0)
    things.push({
      key: "bill-drafts",
      href: "/bills?status=draft",
      title: W.billDrafts(work.bill_drafts),
      about: W.billDraftsAbout,
      icon: <ReceiptText />,
    });
  const { closing } = work;
  if (closing?.opened)
    things.unshift({
      key: "opened",
      href: monthHref(closing.opened.month),
      title: W.monthOpened(show.month(closing.opened.month)),
      about: W.monthOpenedAbout(openUntil),
      icon: <LockOpen />,
    });
  if (head && closing) {
    if (closing.entries > 0)
      things.unshift({
        key: "year-entries",
        href: "/closing",
        title: W.yearEntries(closing.entries),
        about: W.yearEntriesAbout,
        icon: <ShieldCheck />,
      });
    for (const r of closing.requests)
      things.unshift({
        key: r.id,
        href: `${monthHref(r.month)}/open`,
        title: W.askedToOpen(r.name, show.month(r.month)),
        about: r.reason,
        icon: <LockOpen />,
      });
  }
  for (const d of work.devices)
    things.unshift({
      key: d.id,
      href: "/settings/devices",
      title: W.deviceAsks(d.by, d.name),
      about: W.deviceAsksAbout,
      icon: <Smartphone />,
    });
  if (work.attention > 0)
    things.unshift({
      key: "attention",
      href: "/attention",
      title: W.attention(work.attention),
      about: W.attentionAbout,
      icon: <CircleAlert />,
      wrong: true,
    });
  if (closing && closing.changed.length > 0)
    things.unshift({
      key: "changed",
      href: "/closing",
      title: W.monthChanged(closing.changed.map((m) => show.month(m)).join(", ")),
      about: W.monthChangedAbout,
      icon: <CircleAlert />,
      wrong: true,
    });
  return things;
}

export async function Todo({
  title,
  work,
  owner,
  head,
  currency,
  show,
  today,
}: {
  title: string;
  work: WaitingWork;
  owner: boolean;
  head: boolean;
  currency: string;
  show: Show;
  today: string;
}) {
  const things = thingsFor(
    work,
    owner,
    head,
    work.closing?.opened ? await momentText(work.closing.opened.until, show, true) : "",
    currency,
    show,
    today,
    work.approves,
  );
  return (
    <Card aria-labelledby="todo-title">
      <CardHead id="todo-title" title={title} line />
      {things.length === 0 ? (
        <p className="px-4 py-5 text-muted sm:px-6">{W.todoNone}</p>
      ) : (
        <Ten
          label={title}
          items={things.map((thing) => (
            <li key={thing.key} className="flex items-center gap-3 px-4 py-3 sm:px-6">
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-lg [&_svg]:size-5",
                  thing.wrong ? "bg-danger-subtle text-danger" : "bg-tint text-primary",
                )}
              >
                {thing.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="leading-snug font-semibold">{thing.title}</p>
                <p className="text-[15px] text-muted">{thing.about}</p>
              </div>
              <Link
                href={thing.href}
                aria-label={`${W.look}: ${thing.title}`}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                {W.look}
              </Link>
            </li>
          ))}
        />
      )}
    </Card>
  );
}
