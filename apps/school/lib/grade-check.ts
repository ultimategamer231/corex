// What an approver should look at in a grade sheet before families see it.

/** Points up or down from the last period that are worth a second look. */
export const LARGE_CHANGE = 15;

export type GradeRow = { grade: number | null; before: number | null };
export type GradeFlag = { kind: "below" | "down" | "up"; text: string };

const whole = (n: number) => Math.round(n);

/** "Down 17 points" is often a typing mistake; "Below 70" is a student to talk about. */
export function gradeFlags({ grade, before }: GradeRow, passMark: number): GradeFlag[] {
  if (grade === null) return [];
  const flags: GradeFlag[] = [];
  const change = before === null ? 0 : whole(grade - before);
  if (Math.abs(change) >= LARGE_CHANGE)
    flags.push(
      change < 0
        ? { kind: "down", text: `Down ${-change} points` }
        : { kind: "up", text: `Up ${change} points` },
    );
  if (grade < passMark) flags.push({ kind: "below", text: `Below ${passMark}` });
  return flags;
}

const average = (values: number[]): number | null =>
  values.length === 0 ? null : values.reduce((sum, v) => sum + v, 0) / values.length;
const known = (values: (number | null)[]) => values.filter((v): v is number => v !== null);

export function sheetSummary(rows: GradeRow[], passMark: number) {
  const flags = rows.map((r) => gradeFlags(r, passMark));
  return {
    average: average(known(rows.map((r) => r.grade))),
    averageBefore: average(known(rows.map((r) => r.before))),
    below: flags.filter((f) => f.some((x) => x.kind === "below")).length,
    changed: flags.filter((f) => f.some((x) => x.kind !== "below")).length,
    missing: rows.filter((r) => r.grade === null).length,
  };
}

export type SheetStatus =
  "not started" | "draft" | "sent_back" | "submitted" | "approved" | "locked";

/** The words people see; the database says "locked" for grades families can read. */
export const SHEET_LABEL: Record<SheetStatus, string> = {
  "not started": "Not started",
  draft: "Started",
  sent_back: "Sent back",
  submitted: "Submitted",
  approved: "Approved",
  locked: "Published",
};

export function sheetStatus(status: string | null, sentBack?: string | null): SheetStatus {
  if (status === "draft" && sentBack) return "sent_back";
  return status !== null && status in SHEET_LABEL ? (status as SheetStatus) : "not started";
}

/** One line for all sheets of a class in a period: what waits first, then how far it is. */
export function classProgress(statuses: SheetStatus[]): { status: SheetStatus; label: string } {
  const n = (s: SheetStatus) => statuses.filter((x) => x === s).length;
  const all = statuses.length;
  const waiting = n("submitted") + n("approved");
  if (all > 0 && n("locked") === all) return { status: "locked", label: "Published" };
  if (waiting > 0) return { status: "submitted", label: `${waiting} to approve` };
  if (all === 0 || n("not started") === all)
    return { status: "not started", label: SHEET_LABEL["not started"] };
  if (n("locked") === 0) return { status: "draft", label: SHEET_LABEL.draft };
  return { status: "draft", label: `${n("locked")} of ${all} published` };
}

/** "Today", "Yesterday" or `otherwise`, for a day as YYYY-MM-DD. */
export function dayAgo(day: string, today: string, otherwise: string): string {
  if (day === today) return "Today";
  return Date.parse(today) - Date.parse(day) === 86_400_000 ? "Yesterday" : otherwise;
}
