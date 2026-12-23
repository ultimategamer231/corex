// Words and dates for the dashboards.

const DAY = 86_400_000;

export function greeting(hour: number): string {
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** The hour of the day (0 to 23) in the school's time zone. */
export function hourIn(timezone: string, now = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", hourCycle: "h23" })
      .format(now)
      .slice(0, 2),
  );
}

/** Formats a calendar date (YYYY-MM-DD), which has no time zone. */
function part(iso: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}

/** "Tuesday 8 December 2026" */
export function longDay(iso: string): string {
  return part(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).replace(
    ",",
    "",
  );
}

export const weekdayName = (iso: string) => part(iso, { weekday: "long" });
export const shortDay = (iso: string) => part(iso, { day: "numeric", month: "short" });
export const dayNumber = (iso: string) => part(iso, { day: "numeric" });
export const monthName = (iso: string) => part(iso, { month: "short" });

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** Monday 1 to Sunday 7, as the timetable counts them. */
export function isoWeekday(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay() || 7;
}

/** `10:00:00` as "10:00 am". */
export function clock(time: string): string {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

export type SchoolEvent = {
  starts_on: string;
  ends_on: string;
  starts_at: string | null;
  note: string | null;
};

/** "Saturday, 10:00 am. School hall." or "Until 18 December. All grades." */
export function eventDetail(e: SchoolEvent, today: string): string {
  const when =
    e.ends_on > e.starts_on
      ? e.starts_on <= today
        ? `Until ${shortDay(e.ends_on)}`
        : `${weekdayName(e.starts_on)} to ${weekdayName(e.ends_on)} ${shortDay(e.ends_on)}`
      : e.starts_on === today
        ? "Today"
        : weekdayName(e.starts_on);
  const time = e.starts_at ? `, ${clock(e.starts_at)}` : "";
  return `${when}${time}.${e.note ? ` ${e.note}` : ""}`;
}

/** The first of these days, from `today`, with lessons and without a holiday. */
export function nextLessonDay(
  today: string,
  weekdays: ReadonlySet<number>,
  holidays: Pick<SchoolEvent, "starts_on" | "ends_on">[],
): string | null {
  for (let i = 0; i < 21; i++) {
    const day = addDays(today, i);
    if (!weekdays.has(isoWeekday(day))) continue;
    if (holidays.some((h) => day >= h.starts_on && day <= h.ends_on)) continue;
    return day;
  }
  return null;
}

const BANDS = [
  { label: "Kindergarten", from: -Infinity },
  { label: "Elementary", from: 1 },
  { label: "Junior High", from: 7 },
  { label: "Senior High", from: 10 },
];

/**
 * Students per level, in the order of the school. A school with many levels gets one row
 * per division instead: levels called "Grade 1" and up, and everything before them.
 */
export function levelRows(
  levels: { name: string; students: number }[],
): { label: string; detail?: string; value: number }[] {
  if (levels.length <= 8) return levels.map((l) => ({ label: l.name, value: l.students }));
  const groups = new Map<string, { names: string[]; value: number }>();
  for (const l of levels) {
    const grade = Number(/^Grade (\d+)$/i.exec(l.name)?.[1] ?? 0);
    const label = BANDS.findLast((b) => grade >= b.from)?.label ?? "";
    const group = groups.get(label) ?? { names: [], value: 0 };
    group.names.push(l.name);
    group.value += l.students;
    groups.set(label, group);
  }
  return [...groups].map(([label, { names, value }]) => ({ label, detail: span(names), value }));
}

/** "ABC, K-I and K-II" or "Grades 1 to 6" */
function span(names: string[]): string {
  const first = names[0] ?? "";
  const last = names[names.length - 1] ?? "";
  if (names.length > 1 && names.every((n) => n.startsWith("Grade "))) {
    return `Grades ${first.slice(6)} to ${last.slice(6)}`;
  }
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${last}` : first;
}

/** `2026-12` as "December 2026" */
export const monthTitle = (month: string) =>
  part(`${month}-01`, { month: "long", year: "numeric" });
