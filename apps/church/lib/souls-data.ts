// Reading people in follow-up. The database gives a department head only their own.
import { rows, selectAll } from "@corex/product/queries";
import { FOLLOWERS, OFFICE } from "./roles";
import { memberHas, requireRoles } from "./session";
import { type Contact, plusDays } from "./souls";
import type { ChurchDb } from "./supabase";
import type { Follower, Team } from "@/components/contact-fields";

export async function soulsAccess() {
  const session = await requireRoles(FOLLOWERS);
  return { ...session, office: memberHas(session.member, OFFICE) };
}

/** Everybody in follow-up, and those who joined in the last 30 days. */
export async function openContacts(
  supabase: ChurchDb,
  today: string,
  branch: string | undefined,
): Promise<Contact[]> {
  return (await selectAll((from, to) => {
    const query = supabase
      .rpc("contact_list")
      .or(
        `stage.in.(new,contacted,visiting,ready),and(stage.eq.joined,stage_on.gte.${plusDays(today, -30)})`,
      )
      .order("id")
      .range(from, to);
    return branch ? query.eq("branch_id", branch) : query;
  })) as Contact[];
}

/** Whom the office can choose: the teams and people of a branch, or of all it sees. */
export async function choices(
  supabase: ChurchDb,
  branch: string | undefined,
): Promise<{ teams: Team[]; followers: Follower[] }> {
  const departments = supabase
    .from("departments")
    .select("id, name")
    .eq("active", true)
    .order("name")
    .order("id");
  const [teams, followers] = await Promise.all([
    (branch ? departments.eq("branch_id", branch) : departments).then(rows),
    supabase.rpc("follower_list", { p_branch: (branch ?? null) as string }).then(rows),
  ]);
  return { teams, followers: followers as Follower[] };
}
