import { greeting, longDay, todayIso } from "@corex/product/format";
import { monthToDate } from "@corex/product/period";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { AttentionList } from "@corex/ui/components/dashboard";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import {
  CalendarDays,
  CalendarPlus,
  ListOrdered,
  Receipt,
  UserCheck,
  UserPlus,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { PerCurrency, TodayAppointments, VisitsChart } from "./parts";
import { cashTotals, loadCash, receiptCount } from "@/lib/cash";
import { dayBounds, shortName } from "@/lib/clinic";
import { needsYou } from "@/lib/needs";
import { BILLING, CLINICIAN, FRONT_DESK } from "@/lib/roles";
import { memberHas, type Session } from "@/lib/session";
import { unpaidBills } from "@/lib/unpaid";

/** The day of the front desk, doctors, nurses and the cashier. */
export async function DeskDay({ session, timezone }: { session: Session; timezone: string }) {
  const { supabase, member } = session;
  const today = todayIso(timezone);
  const bounds = dayBounds(today, timezone);
  const frontDesk = memberHas(member, FRONT_DESK);
  const doctor = memberHas(member, CLINICIAN);
  let day = supabase
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .gte("starts_at", bounds.start)
    .lt("starts_at", bounds.end)
    .neq("status", "cancelled");
  if (doctor) day = day.eq("clinician_id", member.userId);
  const [visits, appointments, waiting, needs] = await Promise.all([
    supabase.rpc("visits_by_doctor", { p_from: today, p_to: today }).then(rows),
    day,
    supabase
      .from("queue_entries")
      .select("id", { count: "exact", head: true })
      .neq("status", "done"),
    needsYou(session, today),
  ]);
  if (appointments.error) throw new Error(appointments.error.message);
  if (waiting.error) throw new Error(waiting.error.message);
  const seen = visits.find((v) => v.doctor_id === (doctor ? member.userId : null))?.patients ?? 0;
  return (
    <>
      <PageHeader
        title={`${greeting(new Date(), timezone)}, ${shortName(member.displayName)}`}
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
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat
            icon={<UserCheck />}
            label={doctor ? "Your patients today" : "Patients seen today"}
            value={seen}
            detail={doctor ? "Visits you started" : undefined}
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
            label={doctor ? "Your appointments today" : "Appointments today"}
            value={appointments.count ?? 0}
            detail="Not counting cancelled"
            href={frontDesk ? "/appointments" : undefined}
          />
        </div>
        {memberHas(member, BILLING) ? (
          <Money session={session} today={today} timezone={timezone} />
        ) : null}
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <AttentionList id="needs-you" title="Needs you" items={needs} />
          {frontDesk ? (
            <TodayAppointments session={session} bounds={bounds} timezone={timezone} />
          ) : (
            <VisitsChart session={session} today={today} />
          )}
        </div>
      </div>
    </>
  );
}

async function Money({
  session: { supabase },
  today,
  timezone,
}: {
  session: Session;
  today: string;
  timezone: string;
}) {
  const { start, end } = dayBounds(today, timezone);
  const [day, month, open] = await Promise.all([
    loadCash(supabase, start, end),
    loadCash(supabase, dayBounds(monthToDate(today).from, timezone).start, end),
    unpaidBills(supabase),
  ]);
  const owed: Record<string, number> = {};
  for (const b of open)
    owed[b.currency] = (owed[b.currency] ?? 0) + Number(b.total_minor) - Number(b.paid_minor);
  const receipts = receiptCount(day);
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Stat
        icon={<Wallet />}
        href="/reports"
        label="Received today"
        value={<PerCurrency amounts={cashTotals(day)} />}
        detail={`${receipts} ${receipts === 1 ? "receipt" : "receipts"}`}
      />
      <Stat
        icon={<Wallet />}
        label="Received this month"
        value={<PerCurrency amounts={cashTotals(month)} />}
      />
      <Stat
        icon={<Receipt />}
        label="Not paid yet"
        value={<PerCurrency amounts={owed} />}
        detail={`${open.length} ${open.length === 1 ? "bill" : "bills"}`}
        href="/reports?report=unpaid"
      />
    </div>
  );
}
