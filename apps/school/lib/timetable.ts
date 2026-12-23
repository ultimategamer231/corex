// The week of a class or a teacher, laid out by day and lesson time.

export const WEEKDAYS = [
  { day: 1, name: "Monday" },
  { day: 2, name: "Tuesday" },
  { day: 3, name: "Wednesday" },
  { day: 4, name: "Thursday" },
  { day: 5, name: "Friday" },
  { day: 6, name: "Saturday" },
] as const;

export type LessonTime = {
  id: string;
  name: string;
  /** `08:00:00` */
  starts_at: string;
  ends_at: string;
  is_break: boolean;
};

export type Lesson = {
  id: string;
  weekday: number;
  school_period_id: string;
  section_subject_id: string;
  class: string;
  subject: string;
  teacher: string | null;
  room: string | null;
};

/** Monday to Friday, and Saturday when there are lessons on it. */
export function schoolDays(lessons: Pick<Lesson, "weekday">[]) {
  return WEEKDAYS.filter((d) => d.day < 6 || lessons.some((l) => l.weekday === 6));
}

export const lessonAt = (lessons: Lesson[], day: number, periodId: string): Lesson | undefined =>
  lessons.find((l) => l.weekday === day && l.school_period_id === periodId);

/** `08:05` or `08:05:00` as minutes since midnight. */
export function minutes(time: string): number {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return h * 60 + m;
}

/** The time that overlaps a new one, if any. Times may touch. */
export function overlapping<T extends Pick<LessonTime, "id" | "starts_at" | "ends_at">>(
  times: T[],
  next: { id?: string; starts_at: string; ends_at: string },
): T | undefined {
  return times.find(
    (t) =>
      t.id !== next.id &&
      minutes(t.starts_at) < minutes(next.ends_at) &&
      minutes(next.starts_at) < minutes(t.ends_at),
  );
}
