/** What the `dashboard()` function returns. */
export type Dashboard = {
  today: string;
  guests: number;
  joined_week: number;
  agreed: number;
  visited: number;
  came_back: number;
  stamps_week: number;
  rating_average: number | null;
  rating_count: number;
  days: { date: string; stamps: number }[];
  bills_month: number;
  discount_month: number;
  rewards_month: {
    source: "card" | "birthday" | "referral";
    visit_no: number | null;
    used: number;
    discount_minor: number;
  }[];
};

export function greeting(timezone: string, now = new Date()): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
  if (hour < 12) return "Good morning";
  return hour < 17 ? "Good afternoon" : "Good evening";
}

/** "Saturday was your best day", when one day stands out. */
export function bestDay(days: Dashboard["days"]): string | null {
  const sorted = [...days].sort((a, b) => b.stamps - a.stamps);
  const [first, second] = sorted;
  if (!first || first.stamps === 0 || first.stamps === second?.stamps) return null;
  const name = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(
    new Date(first.date),
  );
  return `${name} was the best day`;
}
