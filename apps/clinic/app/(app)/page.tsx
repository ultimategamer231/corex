import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { BarSeries, Panel } from "@corex/ui/components/dashboard";
import { cn } from "@corex/ui/lib/utils";
import { Stat } from "@corex/ui/components/stat";
import {
  AlarmClock,
  CalendarDays,
  CalendarPlus,
  FlaskConical,
  Inbox,
  ListOrdered,
  Pill,
  Receipt,
  Send,
  TriangleAlert,
  UserCheck,
  UserPlus,
  Wallet,
} from "lucide-react";
import { CURRENCIES } from "@corex/core/money";
import type { Metadata } from "next";
import Link from "next/link";
import { appointmentStatus, dayBounds, loadClinicians, shortName, timeOf } from "@/lib/clinic";
import { greeting, longDay, money, personName, todayIso } from "@corex/product/format";
import { getSettings } from "@/lib/org";
import { monthToDate } from "@corex/product/period";
import { rows, selectAll } from "@corex/product/queries";
import { LabBadge } from "@/components/lab-result";
import { getFeatures } from "@/lib/feature-state";
import { depositMoves } from "@/lib/deposits";
import { labList } from "@/lib/lab";
import { canServe, COUNTER_STATE, counters, isLow, loadStock, pharmacyList } from "@/lib/pharmacy";
import { CLINICIAN, FRONT_DESK, LAB, PATIENT_LIST, PHARMACIST, REPORTS } from "@/lib/roles";
import { getSession, memberHas, type Session } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard" };

/** The day's work (SPEC.md 8.4), plus money for the Admin and Cashier. */
export default async function DashboardPage() {
  const session = await getSession();
  const { member } = session;
  const settings = await getSettings();
  const tz = settings.timezone;
  const today = todayIso(tz);
  const title = `${greeting(new Date(), tz)}, ${shortName(member.displayName)}`;
  // The Lab and the Pharmacist see their own work only.
  if (!memberHas(member, PATIENT_LIST)) {
    const { on } = await getFeatures();
    if (memberHas(member, LAB) && on.has("lab_tests"))
      return <LabDay session={session} title={title} today={today} timezone={tz} />;
    if (memberHas(member, PHARMACIST) && on.has("pharmacy"))
      return <PharmacyDay session={session} title={title} today={today} timezone={tz} />;
    return (
      <>
        <PageHeader title={title} description={longDay(today)} />
        <EmptyState
          icon={<Inbox />}
          title="Nothing is waiting for you"
          description="New work appears here."
        />
      </>
    );
  }
  const frontDesk = memberHas(member, FRONT_DESK);
  const showMoney = memberHas(member, REPORTS);
  const bounds = dayBounds(today, tz);
  const { supabase } = session;
  // The last seven days, oldest first, for the visits chart.
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 6 + i);
    return d.toISOString().slice(0, 10);
  });
  const weekStart = dayBounds(week[0] ?? today, tz).start;
  const [recent, visits, appointments, waiting] = await Promise.all([
    selectAll((from, to) =>
      supabase
        .from("encounters")
        .select("opened_at")
        .gte("opened_at", weekStart)
        .lt("opened_at", bounds.end)
        .order("id")
        .range(from, to),
    ),
    selectAll((from, to) =>
      supabase
        .from("encounters")
        .select("patient_id")
        .gte("opened_at", bounds.start)
        .lt("opened_at", bounds.end)
        .order("id")
        .range(from, to),
    ),
    supabase
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .gte("starts_at", bounds.start)
      .lt("starts_at", bounds.end)
      .neq("status", "cancelled"),
    supabase
      .from("queue_entries")
      .select("id", { count: "exact", head: true })
      .neq("status", "done"),
  ]);
  return (
    <>
      <PageHeader
        title={title}
        description={longDay(today)}
        actions={
          frontDesk ? (
            <>
              <Link className={buttonVariants({ variant: "secondary" })} href="/appointments/new">
                <CalendarPlus aria-hidden="true" />
                Book appointment
              </Link>
              <Link className={buttonVariants({ variant: "accent" })} href="/patients/new">
                <UserPlus aria-hidden="true" />
                Register patient
              </Link>
            </>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat
            icon={<UserCheck />}
            label="Patients seen today"
            value={new Set(visits.map((v) => v.patient_id)).size}
          />
          <Stat
            icon={<ListOrdered />}
            label="In the queue"
            value={waiting.count ?? 0}
            detail="Waiting or being seen"
            href={frontDesk ? "/queue" : undefined}
          />
          <Stat
            icon={<CalendarDays />}
            label="Appointments today"
            value={appointments.count ?? 0}
            detail="Not counting cancelled"
            href={memberHas(member, ["admin", ...FRONT_DESK]) ? "/appointments" : undefined}
          />
        </div>
        {showMoney ? <Money session={session} today={today} timezone={tz} /> : null}
        <div className={cn("grid items-start gap-4", frontDesk && "xl:grid-cols-2")}>
          <BarSeries
            id="visits-chart-title"
            title="Visits per day"
            caption="Last 7 days"
            unit="Visits"
            bars={week.map((day) => {
              const next = dayBounds(day, tz);
              const n = recent.filter(
                (v) => v.opened_at >= next.start && v.opened_at < next.end,
              ).length;
              return {
                label: new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
                  timeZone: "UTC",
                  weekday: "short",
                }),
                value: n,
                text: `${n} ${n === 1 ? "visit" : "visits"}`,
              };
            })}
          />
          {frontDesk ? <TodayAppointments session={session} bounds={bounds} timezone={tz} /> : null}
        </div>
      </div>
    </>
  );
}

/** The lab's morning: what waits, what is urgent and what was sent. */
async function LabDay({
  session: { supabase },
  title,
  today,
  timezone,
}: {
  session: Session;
  title: string;
  today: string;
  timezone: string;
}) {
  const [todo, sent] = await Promise.all([
    labList(supabase, { p_list: "todo", p_limit: 200 }),
    labList(supabase, {
      p_list: "sent",
      p_since: dayBounds(today, timezone).start,
      p_limit: 1,
    }),
  ]);
  return (
    <>
      <PageHeader title={title} description={longDay(today)} />
      <div className="flex flex-col gap-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat
            icon={<FlaskConical />}
            label="Tests to do"
            value={Number(todo[0]?.total ?? 0)}
            href="/lab"
          />
          <Stat
            icon={<AlarmClock />}
            label="Urgent"
            value={todo.filter((t) => t.urgent).length}
            detail="These come first"
          />
          <Stat
            icon={<Send />}
            label="Results sent today"
            value={Number(sent[0]?.total ?? 0)}
            href="/lab?tab=sent"
          />
        </div>
        <Panel title="Next in the lab" id="next" link={{ href: "/lab", label: "See all" }}>
          {todo.length === 0 ? (
            <p className="text-muted">Nothing waits. New tests appear here.</p>
          ) : (
            <ul className="-my-2 flex flex-col divide-y divide-border">
              {todo.slice(0, 6).map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <Link
                      className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                      href={`/lab?tab=todo&open=${t.id}`}
                    >
                      {personName(t)}
                    </Link>
                    <span className="ml-3">{t.test_name}</span>
                    <span className="ml-3 text-sm text-muted">{timeOf(t.asked_at, timezone)}</span>
                  </span>
                  <LabBadge test={t} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

/** The pharmacist's day: who waits at the counter, and what is running low. */
async function PharmacyDay({
  session: { supabase },
  title,
  today,
  timezone,
}: {
  session: Session;
  title: string;
  today: string;
  timezone: string;
}) {
  const [lines, stock, given] = await Promise.all([
    pharmacyList(supabase, "open"),
    loadStock(supabase),
    pharmacyList(supabase, "done", dayBounds(today, timezone).start),
  ]);
  const list = counters(lines);
  const active = stock.filter((m) => m.active);
  return (
    <>
      <PageHeader
        title={title}
        description={longDay(today)}
        actions={
          <Link className={buttonVariants({ variant: "accent" })} href="/pharmacy">
            <Pill aria-hidden="true" />
            Give out medicines
          </Link>
        }
      />
      <div className="flex flex-col gap-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat
            icon={<Pill />}
            label="To give out"
            value={list.filter(canServe).length}
            detail="New, or paid and ready"
            href="/pharmacy"
          />
          <Stat
            icon={<TriangleAlert />}
            label="Running low"
            value={active.filter(isLow).length}
            href="/pharmacy/stock?list=order"
          />
          <Stat
            icon={<Send />}
            label="Medicines given today"
            value={given.filter((l) => l.state === "given").length}
            href="/pharmacy/given"
          />
        </div>
        <Panel
          title="Next at the pharmacy"
          id="next"
          link={{ href: "/pharmacy", label: "See all" }}
        >
          {list.length === 0 ? (
            <p className="text-muted">Nobody waits. New prescriptions appear here.</p>
          ) : (
            <ul className="-my-2 flex flex-col divide-y divide-border">
              {list.slice(0, 6).map((c) => {
                const [line] = c.lines;
                const state = COUNTER_STATE[c.state];
                return line ? (
                  <li
                    key={c.encounter}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <span>
                      <Link
                        className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                        href={`/pharmacy?open=${c.encounter}`}
                      >
                        {personName(line)}
                      </Link>
                      <span className="ml-3 text-sm text-muted">
                        {c.lines.length} {c.lines.length === 1 ? "medicine" : "medicines"}
                      </span>
                    </span>
                    <Badge variant={state.variant}>{state.label}</Badge>
                  </li>
                ) : null;
              })}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

async function Money({
  session,
  today,
  timezone,
}: {
  session: Session;
  today: string;
  timezone: string;
}) {
  const { supabase } = session;
  const month = monthToDate(today);
  const start = dayBounds(month.from, timezone).start;
  const todayStart = dayBounds(today, timezone).start;
  type Pay = { amount_minor: number; currency: string; received_at: string };
  type Open = { invoice_id: string | null; total_minor: number | null; paid_minor: number | null };
  const [paid, back, open, deposits] = await Promise.all([
    selectAll<Pay & { deposit_uses: { id: string } | null }>(
      (a, b) =>
        supabase
          .from("payments")
          .select("amount_minor, currency, received_at, deposit_uses(id)")
          .eq("status", "posted")
          .gte("received_at", start)
          .order("id")
          .range(a, b) as unknown as PromiseLike<{
          data: (Pay & { deposit_uses: { id: string } | null })[];
          error: null;
        }>,
    ),
    selectAll((a, b) =>
      supabase
        .from("refunds")
        .select("paid_back_minor, currency, decided_at")
        .eq("status", "approved")
        .gt("paid_back_minor", 0)
        .gte("decided_at", start)
        .order("id")
        .range(a, b),
    ),
    selectAll<{ id: string; currency: string }>(
      (a, b) =>
        supabase
          .from("invoices")
          .select("id, currency")
          .in("status", ["issued", "partially_paid"])
          .order("id")
          .range(a, b) as unknown as PromiseLike<{
          data: { id: string; currency: string }[];
          error: null;
        }>,
    ),
    depositMoves(supabase, start),
  ]);
  const ids = open.map((i) => i.id);
  const balances: Open[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    balances.push(
      ...rows(
        await supabase
          .from("invoice_balances")
          .select("invoice_id, total_minor, paid_minor")
          .in("invoice_id", ids.slice(i, i + 200)),
      ),
    );
  }
  const currencyOf = new Map(open.map((i) => [i.id, i.currency]));
  // Received less given back, as in the cash report.
  const moves: Pay[] = [
    // A deposit counts on the day it came in, not again on the bill.
    ...paid.filter((p) => !p.deposit_uses),
    ...deposits.map((d) => ({ amount_minor: d.amount, currency: d.currency, received_at: d.at })),
    ...back.map((r) => ({
      amount_minor: -Number(r.paid_back_minor),
      currency: r.currency,
      received_at: r.decided_at ?? "",
    })),
  ];
  const sum = (filter: (p: Pay) => boolean, c: string) =>
    moves
      .filter((p) => p.currency === c && filter(p))
      .reduce((t, p) => t + Number(p.amount_minor), 0);
  const owed = (c: string) =>
    balances
      .filter((b) => currencyOf.get(b.invoice_id ?? "") === c)
      .reduce((t, b) => t + Number(b.total_minor ?? 0) - Number(b.paid_minor ?? 0), 0);
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Stat
        icon={<Wallet />}
        href="/reports"
        label="Received today"
        value={<PerCurrency amount={(c) => sum((p) => p.received_at >= todayStart, c)} />}
      />
      <Stat
        icon={<Wallet />}
        label="Received this month"
        value={<PerCurrency amount={(c) => sum(() => true, c)} />}
      />
      <Stat
        icon={<Receipt />}
        label="Outstanding balances"
        value={<PerCurrency amount={owed} />}
        detail="Issued bills not yet paid"
      />
    </div>
  );
}

async function TodayAppointments({
  session,
  bounds,
  timezone,
}: {
  session: Session;
  bounds: { start: string; end: string };
  timezone: string;
}) {
  const { supabase, member } = session;
  let query = supabase
    .from("appointments")
    .select(
      "id, starts_at, clinician_id, status, bookings(full_name), patients(id, first_name, middle_name, last_name)",
    )
    .gte("starts_at", bounds.start)
    .lt("starts_at", bounds.end)
    .neq("status", "cancelled")
    .order("starts_at")
    .limit(12);
  // Clinicians see their own day first.
  if (memberHas(member, CLINICIAN)) query = query.eq("clinician_id", member.userId);
  const [list, clinicians] = await Promise.all([query.then(rows), loadClinicians(supabase)]);
  const name = new Map(clinicians.map((c) => [c.id, c.name]));
  return (
    <Panel
      title={memberHas(member, CLINICIAN) ? "Your appointments today" : "Appointments today"}
      id="appointments"
      link={{ href: "/appointments", label: "See all" }}
    >
      {list.length === 0 ? (
        <p className="text-muted">No appointments today.</p>
      ) : (
        <ul className="-my-2 flex flex-col divide-y divide-border">
          {list.map((a) => {
            const s = appointmentStatus(a.status);
            return (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="mr-3 font-display font-bold">
                    {timeOf(a.starts_at, timezone)}
                  </span>
                  <Link
                    className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                    href={`/appointments/${a.id}`}
                  >
                    {a.patients ? personName(a.patients) : (a.bookings?.full_name ?? "Patient")}
                  </Link>
                  <span className="ml-2 text-sm text-muted">{name.get(a.clinician_id) ?? ""}</span>
                </span>
                <Badge variant={s.variant}>{s.label}</Badge>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/** One line per currency: amounts in USD and LRD are never added together. */
function PerCurrency({ amount }: { amount: (currency: string) => number }) {
  return (
    <span className="flex flex-col">
      {CURRENCIES.map((c) => (
        <span key={c}>{money(amount(c), c)}</span>
      ))}
    </span>
  );
}
