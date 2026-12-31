// Which parts of the product this business has (docs/finance-plan.md, "The packages"). Corex sets
// the package, the Owner hides what nobody uses, and the database checks both again (FIN-46).
import { rows } from "@corex/product/queries";
import { cookies } from "next/headers";
import { cache } from "react";
import { words } from "@/words";
import { ActionError } from "./action";
import { demoInstance } from "./demo";
import { getSession } from "./session";

const PACKAGES = ["basic", "business", "ngo"] as const;
export type PackageName = (typeof PACKAGES)[number];
export type PartId = keyof typeof words.package.parts;
export type Part = { id: PartId; from: PackageName; bought: boolean; enabled: boolean };

/** What a visitor of the demo chose to look at. It changes their own screen and nothing else. */
export const PACKAGE_COOKIE = "finance-package";
const isPackage = (value: unknown): value is PackageName => PACKAGES.some((p) => p === value);

export const getPackage = cache(async () => {
  const { supabase } = await getSession();
  const demo = demoInstance() !== null;
  const [bought, features, list, store] = await Promise.all([
    supabase.from("package").select("name").maybeSingle().then(rows),
    supabase.from("features").select("id, bought, enabled").order("id").limit(100).then(rows),
    supabase.rpc("feature_list").then(rows),
    cookies(),
  ]);
  const real = isPackage(bought?.name) ? bought.name : "business";
  const chosen = demo ? store.get(PACKAGE_COOKIE)?.value : undefined;
  const name = isPackage(chosen) ? chosen : real;
  const parts = list.flatMap(({ id, package: from }): Part[] => {
    const f = features.find((x) => x.id === id);
    if (!f || !isPackage(from) || !(id in words.package.parts)) return [];
    const inIt = PACKAGES.indexOf(from) <= PACKAGES.indexOf(name);
    return [{ id: id as PartId, from, bought: f.bought && (!chosen || inIt), enabled: f.enabled }];
  });
  // A package without a part of its own yet has nothing to show a visitor.
  const packages = PACKAGES.filter((p) => p === "basic" || parts.some((x) => x.from === p));
  return { name, parts, packages };
});

/** On: people work with it. Read: it is not in the package, but there are records of it. */
export type PartState = "on" | "read" | "off";
export const partState = cache(async (id: PartId): Promise<PartState> => {
  const part = (await getPackage()).parts.find((p) => p.id === id);
  if (!part?.enabled) return "off";
  if (part.bought) return "on";
  return (await hasRecords[id]()) ? "read" : "off";
});
const hasRecords: Record<PartId, () => Promise<boolean>> = {
  paying: async () => {
    const { supabase } = await getSession();
    return rows(await supabase.from("payment_runs").select("id").limit(1)).length > 0;
  },
  payroll: async () => {
    const { supabase } = await getSession();
    return rows(await supabase.from("payroll_runs").select("id").limit(1)).length > 0;
  },
  approvals: async () => {
    const { supabase } = await getSession();
    return rows(await supabase.from("expense_requests").select("id").limit(1)).length > 0;
  },
  kept_tax: async () => {
    const { supabase } = await getSession();
    return rows(await supabase.from("supplier_taxes").select("id").limit(1)).length > 0;
  },
  budgets: async () => {
    const { supabase } = await getSession();
    return rows(await supabase.from("budget_amounts").select("account_id").limit(1)).length > 0;
  },
  // It only shows what is written down elsewhere.
  forecast: () => Promise.resolve(false),
  spreading: async () => {
    const { supabase } = await getSession();
    return rows(await supabase.from("cost_spreads").select("id").limit(1)).length > 0;
  },
  projects: async () => {
    const { supabase } = await getSession();
    return rows(await supabase.from("projects").select("id").limit(1)).length > 0;
  },
  branches: async () => {
    const { supabase } = await getSession();
    return rows(await supabase.from("branches").select("id").limit(1)).length > 0;
  },
  hours: async () => {
    const { supabase } = await getSession();
    return rows(await supabase.from("hours").select("id").limit(1)).length > 0;
  },
  // Goods that are counted stay counted in the books with every package.
  stock: async () => {
    const { supabase } = await getSession();
    return rows(await supabase.from("items").select("id").eq("tracked", true).limit(1)).length > 0;
  },
  things: async () => {
    const { supabase } = await getSession();
    return rows(await supabase.from("things").select("id").limit(1)).length > 0;
  },
  loans: async () => {
    const { supabase } = await getSession();
    return rows(await supabase.from("loans").select("id").limit(1)).length > 0;
  },
};

/** What is not in the menu. */
export async function hiddenParts(): Promise<PartId[]> {
  const ids = Object.keys(hasRecords) as PartId[];
  const states = await Promise.all(ids.map(partState));
  return ids.filter((_id, i) => states[i] === "off");
}

/** For every action of a part. The database refuses it too; this knows the package of a visitor. */
export async function requirePart(id: PartId): Promise<void> {
  if ((await partState(id)) !== "on") throw new ActionError(words.package.refused);
}
