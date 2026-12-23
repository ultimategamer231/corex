// A week's timetable for the School demo. Every class gets all its lessons, and no class
// or teacher has two at once.

/** `count` lessons a week of one class subject. */
export type LessonNeed = { subject: string; section: string; teacher: string; count: number };
/** `slot` counts through the week: day × lessons per day + lesson, from 0. */
export type Lesson = { subject: string; slot: number };

/**
 * Lessons and time slots form a graph of classes and teachers whose edges are colored:
 * as long as no class or teacher needs more lessons than there are slots, a full
 * timetable exists (König), and moving lessons along a chain of swaps finds it.
 */
export function buildTimetable(needs: LessonNeed[], days: number, perDay: number): Lesson[] {
  const slots = days * perDay;
  type Edge = { subject: string; section: string; teacher: string; slot: number };
  const bySection = new Map<string, (Edge | undefined)[]>();
  const byTeacher = new Map<string, (Edge | undefined)[]>();
  const week = (map: typeof bySection, key: string) => {
    let row = map.get(key);
    if (!row) map.set(key, (row = Array<Edge | undefined>(slots).fill(undefined)));
    return row;
  };
  const place = (edge: Edge, slot: number) => {
    edge.slot = slot;
    week(bySection, edge.section)[slot] = edge;
    week(byTeacher, edge.teacher)[slot] = edge;
  };

  // One lesson of each subject in turn, so the same subject spreads over the days.
  const edges: Edge[] = [];
  const most = Math.max(0, ...needs.map((n) => n.count));
  for (let round = 0; round < most; round++) {
    for (const { count, ...need } of needs) if (round < count) edges.push({ ...need, slot: -1 });
  }

  for (const edge of edges) {
    const section = week(bySection, edge.section);
    const teacher = week(byTeacher, edge.teacher);
    const sameDay = (slot: number) => {
      const start = Math.floor(slot / perDay) * perDay;
      return section.slice(start, start + perDay).filter((e) => e?.subject === edge.subject).length;
    };
    const load = (slot: number) => {
      const start = Math.floor(slot / perDay) * perDay;
      return section.slice(start, start + perDay).filter(Boolean).length;
    };
    const open = [...section.keys()].filter((i) => !section[i] && !teacher[i]);
    const best = open.sort((a, b) => sameDay(a) - sameDay(b) || load(a) - load(b) || a - b)[0];
    if (best !== undefined) {
      place(edge, best);
      continue;
    }
    const free = section.findIndex((e) => !e);
    const other = teacher.findIndex((e) => !e);
    if (free < 0 || other < 0) throw new Error("A class or teacher has more lessons than time");
    // The teacher is busy at `free`: swap that lesson to `other`, then whatever it hits
    // back to `free`, and so on. The chain never returns to this class.
    const chain: Edge[] = [];
    let next: Edge | undefined = teacher[free];
    for (let i = 0; next; i++) {
      chain.push(next);
      next =
        i % 2 === 0 ? week(bySection, next.section)[other] : week(byTeacher, next.teacher)[free];
    }
    for (const e of chain) {
      week(bySection, e.section)[e.slot] = undefined;
      week(byTeacher, e.teacher)[e.slot] = undefined;
    }
    for (const e of chain) place(e, e.slot === free ? other : free);
    place(edge, free);
  }
  return edges.map(({ subject, slot }) => ({ subject, slot }));
}
