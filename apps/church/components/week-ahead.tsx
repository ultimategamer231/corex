import { rows } from "@corex/product/queries";
import { ComingUp, Panel } from "@corex/ui/components/dashboard";
import { Initials } from "@corex/ui/components/initials";
import { getBranches } from "@/lib/branches";
import { hour, longDay } from "@/lib/door";
import type { EventRow } from "@/lib/events";
import { getSession } from "@/lib/session";
import { plusDays } from "@/lib/souls";

const part = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(new Date(date));

const dayWord = (date: string, today: string) =>
  date === today
    ? "Today"
    : date === plusDays(today, 1)
      ? "Tomorrow"
      : part(date, { weekday: "long", day: "numeric" });

/** The most names that fit; the rest is a number. */
const MOST = 6;

/** Who has a birthday from today until six days from now. */
export async function BirthdaysPanel({ today }: { today: string }) {
  const [{ supabase }, { current }] = await Promise.all([getSession(), getBranches()]);
  let query = supabase
    .rpc("birthdays", { p_from: today, p_until: plusDays(today, 6) }, { count: "exact" })
    .order("on_date")
    .order("name")
    .order("id")
    .limit(MOST);
  if (current) query = query.eq("branch_id", current.id);
  const { data, count, error } = await query;
  if (error) throw new Error(error.message);
  const more = (count ?? 0) - data.length;
  return (
    <Panel
      id="birthdays"
      title="Birthdays this week"
      link={data.length > 0 ? { href: "/messages?list=birthday", label: "Send wishes" } : undefined}
    >
      {data.length === 0 ? (
        <p className="text-sm text-muted">Nobody in the next seven days.</p>
      ) : (
        <ul className="grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((m) => (
            <li key={m.id} className="flex min-w-0 items-center gap-3">
              <Initials name={m.name} />
              <span className="min-w-0">
                <span className="block font-semibold break-words">{m.name}</span>
                <span className="block text-sm text-muted">{dayWord(m.on_date, today)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {more > 0 ? <p className="text-sm text-muted">And {more} more.</p> : null}
    </Panel>
  );
}

/** The next events, without the services of every week. */
export async function EventsPanel({ today }: { today: string }) {
  const [{ supabase }, { current }] = await Promise.all([getSession(), getBranches()]);
  let query = supabase
    .rpc("event_list", { p_from: today, p_until: plusDays(today, 60) })
    .eq("cancelled", false)
    .order("event_date")
    .order("starts_at")
    .order("id")
    .limit(3);
  if (current) query = query.eq("branch_id", current.id);
  const events = rows(await query) as EventRow[];
  return (
    <ComingUp
      id="coming-up"
      link={{ href: "/events", label: "All events" }}
      empty="No events in the next two months."
      events={events.map((e) => ({
        id: e.id,
        title: e.name,
        day: part(e.event_date, { day: "numeric" }),
        month: part(e.event_date, { month: "short" }),
        detail: `${longDay(e.event_date).split(" ")[0]}, ${hour(e.starts_at)}`,
      }))}
    />
  );
}
