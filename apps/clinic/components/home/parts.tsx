// Pieces that the dashboards of several roles share.
import { CURRENCIES } from "@corex/core/money";
import { money, personName } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { BarSeries, Panel } from "@corex/ui/components/dashboard";
import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";
import { appointmentStatus, loadClinicians, timeOf } from "@/lib/clinic";
import { chartColumns, SHOW, type Show } from "@/lib/home";
import { CLINICIAN } from "@/lib/roles";
import { memberHas, type Session } from "@/lib/session";

/** Today, this week or this month: each is its own address. */
export function ShowLinks({ show }: { show: Show }) {
  return (
    <nav
      aria-label="Which days"
      className="w-fit rounded-xl border border-border bg-background p-1"
    >
      <ul className="flex gap-1">
        {(Object.keys(SHOW) as Show[]).map((s) => (
          <li key={s}>
            <Link
              href={s === "today" ? "/" : `/?show=${s}`}
              scroll={false}
              aria-current={s === show ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-lg px-3 text-[15px] font-semibold transition-colors duration-150 sm:px-4",
                s === show ? "bg-primary text-white" : "text-ink-soft hover:bg-surface-muted",
              )}
            >
              {SHOW[s]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** One line per currency: amounts in USD and LRD are never added together. */
export function PerCurrency({ amounts }: { amounts: Record<string, number> }) {
  return (
    <span className="flex flex-col">
      {CURRENCIES.map((c) => (
        <span key={c}>{money(amounts[c] ?? 0, c)}</span>
      ))}
    </span>
  );
}

export async function VisitsChart({
  session: { supabase },
  show = "today",
  today,
  className,
}: {
  session: Session;
  show?: Show;
  today: string;
  className?: string;
}) {
  const columns = chartColumns(show, today);
  const days = await selectAll((a, b) =>
    supabase
      .rpc("visits_by_day", { p_from: columns[0]?.from ?? today, p_to: today })
      .order("day")
      .range(a, b),
  );
  return (
    <BarSeries
      id="visits-chart-title"
      title={show === "month" ? "Visits per week" : "Visits per day"}
      caption={show === "month" ? "Last eight weeks" : "Last seven days"}
      unit="Visits"
      className={className}
      bars={columns.map((c) => {
        const n = days
          .filter((d) => d.day >= c.from && d.day <= c.to)
          .reduce((t, d) => t + d.visits, 0);
        return { label: c.label, value: n, text: `${n} ${n === 1 ? "visit" : "visits"}` };
      })}
    />
  );
}

export async function TodayAppointments({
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
