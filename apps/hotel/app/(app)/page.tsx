import type { AttentionItem } from "@corex/ui/components/dashboard";
import { greeting, longDay, money } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { AttentionList, BarSeries, Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import {
  Banknote,
  BedDouble,
  ClipboardCheck,
  CloudOff,
  Coins,
  DoorClosed,
  LogOut,
  PartyPopper,
  ReceiptText,
  Scale,
  Smartphone,
  SprayCan,
  Tags,
  Undo2,
  Wallet,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { RateButton } from "@/components/bill-parts";
import { Facts } from "@/components/bits";
import { Cell, Head, HotelTable, Total } from "@/components/table";
import { HallsSoon } from "@/components/halls-soon";
import { must } from "@/lib/action";
import { dueOf, getRate } from "@/lib/bill";
import { arrivals, clockTime, lateness, leaving, roomLook } from "@/lib/board";
import { getBoard } from "@/lib/board-data";
import { type Taking, takingOf } from "@/lib/cash";
import { addDays, dayNumber, monthYear, shortDay } from "@/lib/days";
import { getEventsSoon } from "@/lib/event-data";
import { homeFor } from "@/lib/home";
import { METHODS } from "@/lib/money";
import { getSettings } from "@/lib/org";
import { OFFICE, OWNER, roleLabel } from "@/lib/roles";
import { getRules } from "@/lib/rules";
import { getSession, memberHas } from "@/lib/session";
import { getToday } from "@/lib/today";
import { getWaiting } from "@/lib/waiting";

/** Both currencies under each other; the second one only when there is any. */
function Both({ usd, lrd }: { usd: number; lrd: number }) {
  return (
    <>
      {money(usd, "USD")}
      {lrd !== 0 ? <span className="block">{money(lrd, "LRD")}</span> : null}
    </>
  );
}

export default async function HomePage() {
  const { supabase, member } = await getSession();
  if (!memberHas(member, OFFICE)) redirect(homeFor(member.roles));
  must(await supabase.rpc("catch_up"));
  const owner = memberHas(member, OWNER);
  const [{ timezone, baseCurrency }, board, today, waiting, rate, rules] = await Promise.all([
    getSettings(),
    getBoard(),
    getToday(),
    getWaiting(),
    getRate(),
    getRules(),
  ]);
  const header = (
    <PageHeader
      title={`${greeting(new Date(), timezone)}, ${member.displayName.split(" ")[0] ?? ""}`}
      description={longDay(today)}
      actions={
        board.length > 0 ? (
          <Link href="/rooms" className={buttonVariants({ variant: "secondary" })}>
            <BedDouble aria-hidden="true" />
            Room board
          </Link>
        ) : undefined
      }
    />
  );
  if (board.length === 0)
    return (
      <>
        {header}
        <EmptyState
          icon={<BedDouble />}
          title="No rooms yet"
          description={
            owner
              ? "Start with your room types and their prices, for example Standard and Deluxe. Then add the room numbers, a whole floor at once."
              : "The Owner adds the rooms and their prices first."
          }
          action={
            owner ? (
              <Link href="/prices" className={buttonVariants({ variant: "accent" })}>
                <Tags aria-hidden="true" />
                Add a room type
              </Link>
            ) : undefined
          }
        />
      </>
    );
  const monthStart = `${today.slice(0, 7)}-01`;
  // Two weeks of nights; early in the month the days before it too.
  const firstNight = addDays(today, -13);
  const [month, nights, open, last, work, events] = await Promise.all([
    supabase.rpc("takings", { p_from: monthStart, p_to: today }).then(rows),
    supabase.rpc("occupancy", { p_from: firstNight, p_to: today }).then(rows),
    selectAll((from, to) =>
      supabase
        .from("bill_list")
        .select("id, kind, currency, balance_minor, open_minor, status, pay_by, sent_at")
        .gt("balance_minor", 0)
        .order("id")
        .range(from, to),
    ),
    supabase
      .from("closed_days")
      .select("day, note, cash_counts (usd_minor, lrd_minor, usd_expected, lrd_expected, note)")
      .order("day", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(rows),
    supabase.rpc("at_work").then(rows),
    getEventsSoon(`${addDays(today, 2)}T00:00:00Z`),
  ]);
  const list: Taking[] = month.filter((t) => t.day === today);
  const received = list.filter((t) => t.part !== "expense");
  const spent = month.filter((t) => t.part === "expense");
  const looks = board.map((r) => roomLook(r, today));
  const here = looks.filter((l) => l === "in").length;
  const coming = arrivals(board).reduce((n, a) => n + a.rooms.length, 0);
  const usable = board.length - looks.filter((l) => l === "repair").length;
  const dirty = board.filter((r) => !r.stay_id && !r.repair_id && r.state !== "clean");
  const now = new Date();
  const late = leaving(board, today).filter((r) => lateness(r.leave_by, now));
  const due = await dueOf(late.map((r) => r.stay_booking));
  const left = open.filter(
    (b) =>
      b.status !== "in" &&
      b.status !== "booked" &&
      (b.kind === "stay" || ((b.open_minor ?? 0) > 0 && (b.kind !== "company" || b.sent_at))),
  );
  // The bill of an event is written when it is booked, long before anybody has to pay.
  const owed = open
    .filter((b) => b.kind !== "event" || b.status !== "booked")
    .reduce((t, b) => t + (b.balance_minor ?? 0), 0);
  const count = last?.cash_counts;
  const gap =
    count && last.day >= addDays(today, -2)
      ? (
          [
            ["USD", count.usd_minor - count.usd_expected],
            ["LRD", count.lrd_minor - count.lrd_expected],
          ] as const
        )
          .filter(([, d]) => d !== 0)
          .map(([c, d]) => `${money(Math.abs(d), c)} ${d < 0 ? "too little" : "too much"}`)
          .join(", ")
      : "";
  const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
  const unpaid = events.filter(
    (e) =>
      !e.company_id && (e.total_minor ?? 0) > (e.paid_minor ?? 0) && (e.pay_by ?? today) <= today,
  );
  const items: AttentionItem[] = [
    ...(waiting.counted
      ? [
          {
            icon: <ClipboardCheck />,
            title: "The cash is counted",
            detail: "Look at the difference and close the day",
            href: "/close",
            action: "Close",
          },
        ]
      : []),
    ...(waiting.attention
      ? [
          {
            icon: <CloudOff />,
            title: many(waiting.attention, "record needs you", "records need you"),
            detail: "Done without internet",
            href: "/attention",
            action: "Look",
          },
        ]
      : []),
    ...(waiting.requests
      ? [
          {
            icon: <Undo2 />,
            title: many(waiting.requests, "refund or discount", "refunds and discounts"),
            detail: "Somebody asked, you decide",
            href: "/refunds",
            action: "Review",
          },
        ]
      : []),
    ...(waiting.expenses
      ? [
          {
            icon: <Wallet />,
            title: many(waiting.expenses, "expense to approve", "expenses to approve"),
            href: "/expenses",
            action: "Review",
          },
        ]
      : []),
    ...(waiting.toCheck
      ? [
          {
            icon: <Smartphone />,
            title: many(waiting.toCheck, "payment to look for", "payments to look for"),
            detail: "Mobile money or bank, not found yet",
            href: "/bills",
            action: "Check",
          },
        ]
      : []),
    ...late.map((r) => {
      const owes = due.get(r.stay_booking ?? "");
      return {
        icon: <LogOut />,
        title: `${r.stay_guest} should be out since ${clockTime(r.leave_by, timezone)}`,
        detail: `Room ${r.number}${owes ? `, ${money(owes.minor, owes.currency)} to pay` : ""}`,
        href: `/check-out/${r.stay_id}`,
        action: "Open",
      };
    }),
    ...unpaid.map((e) => ({
      icon: <PartyPopper />,
      title: `${e.name} is not paid yet`,
      detail: `${money((e.total_minor ?? 0) - (e.paid_minor ?? 0), e.currency ?? baseCurrency)} for ${e.hall_name}`,
      href: `/halls/${e.id}`,
      action: "Open",
    })),
    ...(gap
      ? [
          {
            icon: <Scale />,
            title: `The cash of ${shortDay(last?.day ?? today)}: ${gap}`,
            detail: [count?.note, last?.note].filter(Boolean).join(". "),
            href: "/close",
            action: "See",
          },
        ]
      : []),
    ...(waiting.repairs
      ? [
          {
            icon: <Wrench />,
            title: many(waiting.repairs, "repair is open", "repairs are open"),
            href: "/repairs",
            action: "See",
          },
        ]
      : []),
  ];
  const payRows = Object.entries(METHODS).map(([method, name]) => ({
    name,
    usd: takingOf(received, "USD", { method }),
    lrd: takingOf(received, "LRD", { method }),
  }));
  return (
    <>
      <AutoRefresh />
      {header}
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
          <Stat
            icon={<DoorClosed />}
            label="Rooms tonight"
            value={`${here + coming} of ${usable}`}
            detail={`${here} are here, ${coming} still arrive`}
            href="/rooms"
          />
          <Stat
            icon={<Banknote />}
            label="Received today"
            value={<Both usd={takingOf(received, "USD")} lrd={takingOf(received, "LRD")} />}
            href="/bills"
          />
          {owner ? (
            <>
              <Stat
                icon={<ReceiptText />}
                label="Not paid yet"
                value={money(owed, baseCurrency)}
                detail={
                  left.length > 0
                    ? `${many(left.length, "guest has", "guests have")} left`
                    : "All from guests who are here"
                }
                href={left.length > 0 ? "/bills?show=open" : "/bills"}
              />
              <Stat
                icon={<Wallet />}
                label={`Spent in ${monthYear(today).split(" ")[0]}`}
                value={<Both usd={takingOf(spent, "USD")} lrd={takingOf(spent, "LRD")} />}
                href="/expenses"
              />
            </>
          ) : (
            <>
              <Stat
                icon={<SprayCan />}
                label="To clean"
                value={dirty.length}
                detail={
                  dirty.some((r) => r.next_id)
                    ? `${dirty.filter((r) => r.next_id).length} needed today`
                    : "None needed today"
                }
                href="/clean"
              />
              <Stat
                icon={<Coins />}
                label="Rate today"
                value={rate ? `L$${rate.lrd_per_usd}` : "Not set"}
                detail={
                  rate
                    ? `For US$1, since ${shortDay(rate.set_at.slice(0, 10))}`
                    : "Needed for payments in the other currency"
                }
                href="/bills"
              />
            </>
          )}
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-6">
            <AttentionList id="needs" title="Needs you" items={items} />
            <HallsSoon events={events} today={today} timezone={timezone} />
            <BarSeries
              id="nights"
              title="Rooms taken each night"
              caption={`${usable} rooms can be used now`}
              unit="Rooms"
              bars={nights.map((n) => ({
                label: String(dayNumber(n.night)),
                value: n.taken,
                text: `${shortDay(n.night)}: ${many(n.taken, "room", "rooms")}`,
              }))}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            <Panel
              id="received"
              title="Money received today"
              caption="The two currencies are never added together"
            >
              <HotelTable label="Money received today" bare>
                <Head
                  columns={[
                    "How",
                    { label: "US dollars", right: true },
                    { label: "Liberian dollars", right: true },
                  ]}
                />
                <tbody>
                  {payRows.map((r) => (
                    <tr key={r.name}>
                      <Cell>{r.name}</Cell>
                      <Cell right>{money(r.usd, "USD")}</Cell>
                      <Cell right>{money(r.lrd, "LRD")}</Cell>
                    </tr>
                  ))}
                </tbody>
                <Total
                  cells={[
                    "Total",
                    money(takingOf(received, "USD"), "USD"),
                    money(takingOf(received, "LRD"), "LRD"),
                  ]}
                />
              </HotelTable>
            </Panel>
            {owner ? (
              <Panel id="rate" title="Rate of the day">
                <div className="flex flex-col items-start gap-3">
                  <p className="text-[15px] text-ink-soft">
                    {rate
                      ? `Since ${shortDay(rate.set_at.slice(0, 10))}, ${clockTime(rate.set_at, timezone)}. Press to change it.`
                      : "Needed for payments in the other currency."}
                  </p>
                  <RateButton rate={rate?.lrd_per_usd ?? null} />
                </div>
              </Panel>
            ) : (
              <Panel id="may" title="What you may decide" caption="Set by the Owner">
                <Facts
                  rows={[
                    ["Discount", `Up to ${rules.manager_discount_percent}%`],
                    [
                      "Expenses of one person a day",
                      `Up to ${money(rules.manager_expense_usd_minor, "USD")}`,
                    ],
                    ["Refund somebody else asked for", "Yes"],
                    ["Guest leaves with an open bill", "Yes, with a reason"],
                    ["Prices and staff", "Only the Owner"],
                  ]}
                />
              </Panel>
            )}
            <Panel id="work" title="Who works today">
              {work.length === 0 ? (
                <p className="text-[15px] text-ink-soft">Nobody has signed in today yet.</p>
              ) : (
                <Facts
                  rows={work.map((w) => [
                    <span key="n">
                      <span className="block font-semibold text-ink">{w.name}</span>
                      <span className="block text-sm">{roleLabel(w.roles)}</span>
                    </span>,
                    w.cleaned > 0
                      ? many(w.cleaned, "room cleaned", "rooms cleaned")
                      : `Since ${clockTime(w.since, timezone)}`,
                  ])}
                />
              )}
            </Panel>
          </div>
        </div>
      </div>
    </>
  );
}
