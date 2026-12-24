// The member list of the office (the `member_list` view) and the words around it.
import { cleanSearch, phonePart } from "@corex/product/search";
import type { Branches } from "./branches";
import type { ChurchDb, Database } from "./supabase";

type Row = Database["church"]["Views"]["member_list"]["Row"];
/** Columns of a view are nullable in the generated types; these never are. */
type Always =
  | "id"
  | "branch_id"
  | "number"
  | "first_name"
  | "last_name"
  | "name"
  | "status"
  | "source"
  | "created_at"
  | "no_messages";
export type MemberRow = Omit<Row, Always> & { [K in Always]: NonNullable<Row[K]> };

export const SHOW = {
  all: "Everyone",
  new: "New",
  away: "Not seen in six weeks",
  excused: "Excused",
  left: "Left",
} as const;
export type Show = keyof typeof SHOW;
export const isShow = (value: unknown): value is Show =>
  typeof value === "string" && Object.hasOwn(SHOW, value);

/** Somebody is new for four weeks. */
export const NEW_DAYS = 28;

export const STATUS = {
  active: "Active",
  left: "Left the church",
  deceased: "Passed away",
} as const;
export type Status = keyof typeof STATUS;

export const EXCUSE = {
  abroad: "Abroad",
  sick: "Sick",
  school: "At school",
  work: "Working",
  family: "Family matter",
  other: "Other reason",
} as const;
export type Excuse = keyof typeof EXCUSE;

export const FAMILY_ROLE = {
  husband: "Husband",
  wife: "Wife",
  parent: "Parent",
  child: "Child",
  relative: "Relative",
} as const;
export type FamilyRole = keyof typeof FAMILY_ROLE;

/** Husband, or Daughter for a child who is a woman. */
export function familyWord(role: string | null, gender: string | null): string {
  if (role === "child" && gender) return gender === "female" ? "Daughter" : "Son";
  return FAMILY_ROLE[role as FamilyRole] ?? "Family";
}

export function daysBefore(today: string, days: number): string {
  return new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
}

/** A full number of years: 2 for a child born on 2024-05-02, seen on 2026-12-23. */
export function age(birthDate: string, today: string): number {
  const years = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return today.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

type Filter = { search: string; show: Show; today: string; branches: Pick<Branches, "current"> };

/** The people a filter shows; `head` only counts them. */
export function memberQuery(
  db: ChurchDb,
  { search, show, today, branches }: Filter,
  options: { head?: boolean } = {},
) {
  let query = db.from("member_list").select("*", { count: "exact", head: options.head ?? false });
  if (branches.current) query = query.eq("branch_id", branches.current.id);
  const term = cleanSearch(search);
  if (term) {
    const phone = phonePart(term);
    // Anything may stand between the words: "Grace Toe" also finds "Grace M. Toe".
    const words = term.replace(/\s+/g, "*");
    query = query.or(
      phone
        ? `phone.like.*${phone}*,number.ilike.*${phone}*`
        : `name.ilike.*${words}*,number.ilike.*${term.replace(/\s+/g, "-")}*`,
    );
  }
  query = show === "left" ? query.neq("status", "active") : query.eq("status", "active");
  if (show === "new") query = query.gte("joined_on", daysBefore(today, NEW_DAYS));
  if (show === "away") query = query.eq("away", true);
  if (show === "excused") query = query.not("excuse", "is", null);
  return query.order("last_name").order("first_name").order("id");
}

export type MemberState = { label: string; tone: "brand" | "info" | "neutral" | "warning" };

/** The one word beside a name: what the office should know first. */
export function memberState(
  m: Pick<MemberRow, "status" | "joined_on" | "excuse" | "away">,
  today: string,
): MemberState {
  if (m.status !== "active") return { label: STATUS[m.status as Status], tone: "neutral" };
  if (m.excuse)
    return { label: `Excused: ${EXCUSE[m.excuse as Excuse].toLowerCase()}`, tone: "neutral" };
  if (m.away) return { label: "Six weeks away", tone: "warning" };
  if (m.joined_on && m.joined_on >= daysBefore(today, NEW_DAYS))
    return { label: "New", tone: "info" };
  return { label: "Active", tone: "brand" };
}

/** "Apr 2019": the day matters to nobody in a list. */
export function monthYear(value: string | null, style: "short" | "long" = "short"): string {
  if (!value) return "Not known";
  return new Intl.DateTimeFormat("en-GB", {
    month: style,
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

/** "14 May": a birthday without saying how old somebody is. */
export function dayMonth(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(value));
}
