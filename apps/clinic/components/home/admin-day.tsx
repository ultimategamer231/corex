import { greeting, longDay, money, todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { RecentActivity } from "@corex/product/components/activity-list";
import { AttentionList, Panel } from "@corex/ui/components/dashboard";
import { Initials } from "@corex/ui/components/initials";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import { CalendarDays, ListOrdered, MonitorSmartphone, UserCheck, Wallet } from "lucide-react";
import Link from "next/link";
import { PerCurrency, ShowLinks, VisitsChart } from "./parts";
import { loadActivity } from "@/lib/activity";
import { cashTotals, loadCash, receiptCount } from "@/lib/cash";
import { dayBounds, shortName } from "@/lib/clinic";
import { getFeatures } from "@/lib/feature-state";
import { loadDoctors } from "@/lib/front-desk";
import { SHOW, shares, type Show, showPeriod } from "@/lib/home";
import { needsYou } from "@/lib/needs";
import type { Session } from "@/lib/session";
import type { ClinicDb } from "@/lib/supabase";
import { waitText } from "@/lib/wards";

/** Who waits now, and since when the first of them. */
async function loadQueue(db: ClinicDb) {
  const [all, first] = await Promise.all([
    db.from("queue_entries").select("id", { count: "exact", head: true }).neq("status", "done"),
    db
      .from("queue_entries")
      .select("arrived_at")
      .in("status", ["waiting", "with_nurse"])
      .order("arrived_at")
      .limit(1)
      .then(rows),
  ]);
  if (all.error) throw new Error(all.error.message);
  return { count: all.count ?? 0, since: first[0]?.arrived_at };
}

/** Online bookings made in the days, and how many nobody has checked. */
async function loadBooked(db: ClinicDb, start: string, end: string) {
  const [made, open] = await Promise.all([
    db
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .gte("created_at", start)
      .lt("created_at", end),
    db
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .is("patient_id", null)
      .eq("status", "booked")
      .gte("starts_at", new Date(Date.now() - 86_400_000).toISOString()),
  ]);
  if (made.error) throw new Error(made.error.message);
  if (open.error) throw new Error(open.error.message);
  return { made: made.count ?? 0, open: open.count ?? 0 };
}

async function appointmentsIn(db: ClinicDb, start: string, end: string): Promise<number> {
  const { count, error } = await db
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .gte("starts_at", start)
    .lt("starts_at", end)
    .neq("status", "cancelled");
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/** How the place runs: who came, what was billed and received, and what needs an answer. */
export async function AdminDay({
  session,
  show,
  timezone,
}: {
  session: Session;
  show: Show;
  timezone: string;
}) {
  const { supabase, member } = session;
  const today = todayIso(timezone);
  const period = showPeriod(show, today);
  const start = dayBounds(period.from, timezone).start;
  const end = dayBounds(today, timezone).end;
  const { on } = await getFeatures();
  const online = on.has("online_booking");
  const [visits, queue, booked, appointments, cash, billed, needs, doctors, activity] =
    await Promise.all([
      supabase.rpc("visits_by_doctor", { p_from: period.from, p_to: period.to }).then(rows),
      loadQueue(supabase),
      online ? loadBooked(supabase, start, end) : null,
      online ? null : appointmentsIn(supabase, start, end),
      loadCash(supabase, start, end),
      supabase.rpc("billed_by_kind", { p_from: period.from, p_to: period.to }).then(rows),
      needsYou(session, today),
      loadDoctors(supabase),
      loadActivity(supabase, timezone, { limit: 5 }),
    ]);
  const all = visits.find((v) => v.doctor_id === null);
  const seen = new Map(visits.map((v) => [v.doctor_id, v.patients]));
  const receipts = receiptCount(cash);
  const work = shares(billed.map((b) => ({ ...b, amount_minor: Number(b.amount_minor) })));
  const days = SHOW[show].toLowerCase();
  const range = `from=${period.from}&to=${period.to}`;
  return (
    <>
      <PageHeader
        title={`${greeting(new Date(), timezone)}, ${shortName(member.displayName)}`}
        description={longDay(today)}
        actions={<ShowLinks show={show} />}
      />
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
          <Stat
            icon={<UserCheck />}
            label="Patients seen"
            value={all?.patients ?? 0}
            detail={`${all?.new_patients ?? 0} of them new`}
            href={`/reports?report=doctors&${range}`}
          />
          <Stat
            icon={<ListOrdered />}
            label="In the queue now"
            value={queue.count}
            detail={queue.since ? `Longest wait ${waitText(queue.since)}` : "Nobody is waiting"}
          />
          {booked ? (
            <Stat
              icon={<MonitorSmartphone />}
              label="Booked online"
              value={booked.made}
              detail={`${booked.open} to check`}
              href="/appointments"
            />
          ) : (
            <Stat
              icon={<CalendarDays />}
              label="Appointments"
              value={appointments ?? 0}
              detail="Not counting cancelled"
              href="/appointments"
            />
          )}
          <Stat
            icon={<Wallet />}
            label={`Received ${days}`}
            value={<PerCurrency amounts={cashTotals(cash)} />}
            detail={`${receipts} ${receipts === 1 ? "receipt" : "receipts"}`}
            href={`/reports?report=cash&${range}`}
          />
        </div>
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,8fr)_minmax(0,5fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <VisitsChart session={session} show={show} today={today} />
            <Panel
              id="billed"
              title={`Billed ${days}`}
              caption={
                work.rows.length
                  ? `The bars compare ${work.currency === "USD" ? "US dollars" : "Liberian dollars"}`
                  : undefined
              }
              link={{ href: `/reports?report=services&${range}`, label: "Full report" }}
            >
              {work.rows.length === 0 ? (
                <p className="text-muted">No bills yet.</p>
              ) : (
                <ul className="flex flex-col gap-4">
                  {work.rows.map((r) => (
                    <li key={r.label} className="flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="font-semibold">{r.label}</span>
                        <span className="tabular-nums">
                          {r.amounts.map((a) => money(a.minor, a.currency)).join(" and ")}
                        </span>
                      </div>
                      {r.label === "Discounts" ? null : (
                        <div aria-hidden="true" className="h-2 rounded-full bg-surface-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${r.share}%` }}
                          />
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <AttentionList id="needs-you" title="Needs you" items={needs} />
            <Panel
              id="doctors"
              title="Doctors"
              caption={`Patients seen ${days}, and who waits now`}
              link={{ href: `/reports?report=doctors&${range}`, label: "Report" }}
            >
              {doctors.length === 0 ? (
                <p className="text-muted">
                  No doctors yet.{" "}
                  <Link
                    className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                    href="/settings?tab=users"
                  >
                    Add one
                  </Link>
                </p>
              ) : (
                <ul className="-my-2 flex flex-col divide-y divide-border-subtle">
                  {doctors.map((d) => (
                    <li key={d.id} className="flex items-center gap-3 py-3">
                      <Initials name={d.name} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{d.name}</p>
                        <p className="text-sm text-muted">
                          {seen.get(d.id) ?? 0} seen
                          {d.inVisit ? `, ${d.inVisit} with the doctor now` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 text-[15px] font-semibold">
                        {d.waiting} waiting
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel
              id="recent"
              title="Recent activity"
              link={{ href: "/activity", label: "See all" }}
            >
              <RecentActivity entries={activity.entries} timezone={timezone} />
            </Panel>
          </div>
        </div>
      </div>
    </>
  );
}
