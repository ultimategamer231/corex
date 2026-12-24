// Branches (CHU-19). The database shows each person only their own; a church with one
// branch never sees the word.
import { rows } from "@corex/product/queries";
import { cookies } from "next/headers";
import { cache } from "react";
import { OFFICE } from "./roles";
import { getSession, memberHas } from "./session";

export type Branch = { id: string; name: string };

/** Which branch somebody with several is looking at; empty means all of them. */
export const BRANCH_COOKIE = "corex_branch";

export type Branches = {
  /** The active branches this person works in, the main one first. */
  all: Branch[];
  /** Null: all of them together. */
  current: Branch | null;
  /** True when there is something to choose. */
  several: boolean;
};

export const getBranches = cache(async (): Promise<Branches> => {
  const { supabase } = await getSession();
  const all = rows(
    await supabase
      .from("branches")
      .select("id, name")
      .eq("active", true)
      .order("is_main", { ascending: false })
      .order("name"),
  );
  if (all.length <= 1) return { all, current: all[0] ?? null, several: false };
  const chosen = (await cookies()).get(BRANCH_COOKIE)?.value;
  return { all, current: all.find((b) => b.id === chosen) ?? null, several: true };
});

/**
 * Every open branch of the church by name, also ones this person does not work in: where a
 * member can move to. Empty for everybody outside the office.
 */
export const churchBranches = cache(async (): Promise<Branch[]> => {
  const { supabase, member } = await getSession();
  return memberHas(member, OFFICE) ? rows(await supabase.rpc("church_branches")) : [];
});
