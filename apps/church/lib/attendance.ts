import { rows } from "@corex/product/queries";
import { shortDay } from "./door";
import type { ChurchDb } from "./supabase";

export type ServiceDay = { date: string; members: number; guests: number };

/** The last days with a main service where somebody was checked in, the oldest first. */
export async function lastServiceDays(
  db: ChurchDb,
  branch: string | null,
  days = 8,
): Promise<ServiceDay[]> {
  let query = db
    .from("service_totals")
    .select("service_date, members, guests")
    .eq("is_main", true)
    .gt("members", 0)
    .order("service_date", { ascending: false })
    .order("id")
    // A few services on one day, in a few branches.
    .limit(days * 40);
  if (branch) query = query.eq("branch_id", branch);
  return sumDays(rows(await query), days);
}

export function sumDays(
  services: { service_date: string | null; members: number | null; guests: number | null }[],
  days: number,
): ServiceDay[] {
  const byDate = new Map<string, ServiceDay>();
  for (const s of services) {
    const date = s.service_date ?? "";
    const day = byDate.get(date) ?? { date, members: 0, guests: 0 };
    day.members += s.members ?? 0;
    day.guests += s.guests ?? 0;
    byDate.set(date, day);
  }
  return [...byDate.values()].toSorted((a, b) => a.date.localeCompare(b.date)).slice(-days);
}

export const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export const whoCame = (day: Pick<ServiceDay, "members" | "guests">): string =>
  `${count(day.members, "member", "members")} and ${count(day.guests, "guest", "guests")}`;

/** The two parts of each column. */
export const PEOPLE = ["Members", "Guests"] as const;

/** For the chart: guests on top of the members. */
export const serviceBars = (days: ServiceDay[]) =>
  days.map((d) => ({
    label: shortDay(d.date),
    value: d.members + d.guests,
    top: d.guests,
    text: `${(d.members + d.guests).toLocaleString("en-US")}, ${whoCame(d)}`,
  }));
