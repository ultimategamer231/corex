// Hours as people type and read them. Nothing here needs the server: the desk without internet uses it too.
import { words } from "@/words";

const W = words.hours;

/** "7:30", "7.5" or "7,5" in minutes; null when it is something else or no time at all. */
export function minutesOf(typed: string): number | null {
  const text = typed.trim();
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(text);
  const plain = /^\d{0,2}(?:[.,]\d{1,2})?$/.test(text) && /\d/.test(text);
  const minutes = clock
    ? Number(clock[1]) * 60 + Number(clock[2])
    : plain
      ? Math.round(Number(text.replace(",", ".")) * 60)
      : null;
  return minutes === null || minutes === 0 ? null : minutes;
}

/** For a field: 450 minutes are "7:30". */
export const typedTime = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;

/** "7 h 30 min" */
export const timeText = (minutes: number) => W.length(Math.floor(minutes / 60), minutes % 60);

export type HoursState = keyof typeof W.states;
export const HOURS_LOOK = { waiting: "waits", approved: "done", sent_back: "wrong" } as const;
