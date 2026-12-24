// Soul-winning: people the church met, from the first contact until they join
// (docs/church-plan.md, C6).
import { shortDay } from "./door";

export const STAGES = ["new", "contacted", "visiting", "ready", "joined"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_NAME: Record<Stage, string> = {
  new: "New contact",
  contacted: "Contacted",
  visiting: "Visiting",
  ready: "Ready to join",
  joined: "Joined",
};

export const NEXT_STEP = {
  call: "Call",
  visit: "Visit",
  class: "New members' class",
  baptism: "Baptism",
  other: "Something else",
} as const;
export type NextStep = keyof typeof NEXT_STEP;

export const NOTE_KIND = {
  call: "A call or message",
  visit: "A visit",
  came: "Came to church",
  other: "Something else",
} as const;
export type NoteKind = keyof typeof NOTE_KIND;

const WANTS: Record<string, string> = {
  visit: "a call or visit",
  prayer: "prayer",
  membership: "to become a member",
};

/** A row of `contact_list()`. */
export type Contact = {
  id: string;
  branch_id: string;
  name: string;
  phone: string | null;
  address: string | null;
  met_where: string | null;
  met_on: string;
  from_service: string | null;
  invited_by: string | null;
  wants: string[];
  department_id: string | null;
  team: string | null;
  follower: string | null;
  follower_name: string | null;
  mine: boolean;
  stage: Stage | "stopped";
  stage_on: string;
  next_step: NextStep | null;
  next_on: string | null;
  late: boolean;
  member_id: string | null;
  member_number: string | null;
  reason: string | null;
  visits: number;
  came: number;
  last_note: string | null;
  last_on: string | null;
};

const list = (words: string[]) =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/** "a call or visit and prayer", or null when they asked for nothing. */
export const askedFor = (c: Pick<Contact, "wants">): string | null =>
  list(c.wants.map((w) => WANTS[w] ?? w)) || null;

/** How the church met them: "Guest on 20 Dec, invited by Grace Toe". */
export function howMet(
  c: Pick<Contact, "from_service" | "met_on" | "met_where" | "invited_by">,
): string {
  const where = c.from_service
    ? `Guest on ${shortDay(c.met_on)}`
    : (c.met_where ?? `Met on ${shortDay(c.met_on)}`);
  return c.invited_by ? `${where}, invited by ${c.invited_by}` : where;
}

const times = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The one line under a name on the board: what matters most at that point. */
export function boardLine(c: Contact): string {
  if (c.stage === "joined") return `Now ${c.member_number ?? "a member"}, all notes kept`;
  if (c.stage === "stopped") return c.reason ?? "";
  if (c.stage === "visiting" && c.visits > 0)
    return times(c.visits, "visit") + (c.came > 0 ? `, came ${times(c.came, "time")}` : "");
  return c.last_note ?? howMet(c);
}

/** "Visit on 27 Dec", or "Call was due 20 Dec" once the day has passed. */
export function nextWords(
  c: Pick<Contact, "stage" | "stage_on" | "next_step" | "next_on" | "late">,
): string {
  if (c.stage === "joined") return `Joined ${shortDay(c.stage_on)}`;
  if (c.stage === "stopped") return `Stopped ${shortDay(c.stage_on)}`;
  if (!c.next_step || !c.next_on) return "Nothing planned";
  const what = c.next_step === "other" ? "Next step" : NEXT_STEP[c.next_step];
  return `${what} ${c.late ? "was due" : "on"} ${shortDay(c.next_on)}`;
}

/** The stage after this one, for the button "Move to ..."; joining has its own form. */
export function nextStage(stage: Contact["stage"]): Stage | null {
  if (stage === "stopped" || stage === "joined" || stage === "ready") return null;
  return STAGES[STAGES.indexOf(stage) + 1] ?? null;
}

/** Late first, then by day; people without a plan last. */
export const byDue = (a: Contact, b: Contact) =>
  (a.next_on ?? "9999").localeCompare(b.next_on ?? "9999") || a.name.localeCompare(b.name);

/** The first day of the quarter a day is in. */
export function quarterStart(day: string): string {
  const month = Math.floor((Number(day.slice(5, 7)) - 1) / 3) * 3 + 1;
  return `${day.slice(0, 5)}${String(month).padStart(2, "0")}-01`;
}

/** A day so many days later. */
export const plusDays = (day: string, n: number) =>
  new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);

/** The last word is the last name: "Mary Ann Toe". */
export function splitName(name: string): { first: string; last: string } {
  const words = name.trim().split(/\s+/);
  return words.length < 2
    ? { first: words[0] ?? "", last: "" }
    : { first: words.slice(0, -1).join(" "), last: words.at(-1) ?? "" };
}
