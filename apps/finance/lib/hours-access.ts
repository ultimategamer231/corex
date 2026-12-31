import { rows } from "@corex/product/queries";
import { cache } from "react";
import type { Choice } from "@/components/money/options";
import { type PartState, partState } from "./parts";
import { hasAnyRole, MANAGER, READERS } from "./roles";
import { getSession } from "./session";
import type { FinanceDb } from "./supabase";

export type HoursAccess = {
  state: PartState;
  /** May write down hours: the office for everybody, staff who belong to an employee for themselves. */
  writes: boolean;
  /** The office approves; nobody but the Owner their own (the database checks it). */
  office: boolean;
  /** Sees the hours of everybody. */
  all: boolean;
  /** Who can be chosen; null for staff, who are not asked. */
  people: Choice[] | null;
  /** Everybody with hours, also those who left. */
  names: Map<string, string>;
  /** The employee this person is, if any. */
  me: string | null;
};

/** What somebody may do with hours (FIN-104). */
export async function hoursAccess(db: FinanceDb, roles: readonly string[]): Promise<HoursAccess> {
  const state = await partState("hours");
  const all = hasAnyRole(roles, READERS);
  const office = state === "on" && hasAnyRole(roles, MANAGER);
  const people =
    state === "off"
      ? []
      : rows(await db.rpc("hours_people").order("name").order("id").limit(1000)).map((p) => ({
          ...p,
        }));
  const me = people.find((p) => p.me)?.id ?? null;
  return {
    state,
    all,
    office,
    writes: state === "on" && (office || (me !== null && roles.includes("staff"))),
    people: office ? people.filter((p) => p.active).map(({ id, name }) => ({ id, name })) : null,
    names: new Map(people.map((p) => [p.id, p.name])),
    me,
  };
}

/** For the menu: whether somebody has a page of hours. */
export const mayWriteHours = cache(async (): Promise<boolean> => {
  const { supabase, member } = await getSession();
  if (hasAnyRole(member.roles, READERS)) return true;
  return (await hoursAccess(supabase, member.roles)).writes;
});
