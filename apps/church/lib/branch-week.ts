// The branches beside each other for the last week with a main service: from Monday to Sunday,
// so a church that meets on Saturday and mobile money sent during the week are both in it.
import { selectAll } from "@corex/product/queries";
import type { ChurchDb, Database } from "./supabase";

type Row = Database["church"]["Functions"]["branch_totals"]["Returns"][number];
export type BranchWeek = Omit<Row, "lrd_minor" | "usd_minor" | "last_day" | "pastors"> & {
  /** Null for somebody who does not see giving. */
  lrd_minor: number | null;
  usd_minor: number | null;
  last_day: string | null;
  pastors: string | null;
};

const shift = (day: string, days: number) => {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};

/** The last Sunday, today included. */
export const lastSunday = (today: string): string =>
  shift(today, -new Date(`${today}T00:00:00Z`).getUTCDay());

const read = (db: ChurchDb, sunday: string) =>
  selectAll((from, to) =>
    db
      .rpc("branch_totals", { p_from: shift(sunday, -6), p_until: sunday })
      .order("is_main", { ascending: false })
      .order("name")
      .order("branch_id")
      .range(from, to),
  ).then((list) => list as BranchWeek[]);

export async function branchWeek(
  db: ChurchDb,
  today: string,
): Promise<{ sunday: string; branches: BranchWeek[] }> {
  const sunday = lastSunday(today);
  const branches = await read(db, sunday);
  // On a Sunday morning, before anybody came, last week still says more.
  if (sunday !== today || branches.some((b) => b.days + b.open_days + b.closed_days > 0))
    return { sunday, branches };
  const before = shift(sunday, -7);
  return { sunday: before, branches: await read(db, before) };
}

export type Offering = "closed" | "waiting" | "none";
/** Whether the money of that week was counted by two people and closed. */
export const offeringOf = (b: Pick<BranchWeek, "open_days" | "closed_days">): Offering =>
  b.open_days > 0 ? "waiting" : b.closed_days > 0 ? "closed" : "none";
