import { rows } from "@corex/product/queries";
import { redirect } from "next/navigation";
import { cache } from "react";
import { type PartState, partState } from "./parts";
import { hasAnyRole, MANAGER, READERS } from "./roles";
import { getSession, type Session } from "./session";

/** True for the office, and for staff the Owner lets look after the goods (staff_rights). */
export const mayKeepStock = cache(async (): Promise<boolean> => {
  const { supabase } = await getSession();
  return rows(await supabase.rpc("may_keep_stock"));
});

export type StockAccess = {
  state: PartState;
  /** Counts goods, takes in deliveries and writes down what broke. */
  keeps: boolean;
  /** Also orders, and everything with money. */
  office: boolean;
  /** Sees what goods cost. Staff never do (FIN-108). */
  costs: boolean;
};

/** The door of every page about stock. */
export async function requireStockPage(): Promise<Session & StockAccess> {
  const [session, state, keeps] = await Promise.all([
    getSession(),
    partState("stock"),
    mayKeepStock(),
  ]);
  const { roles } = session.member;
  const costs = hasAnyRole(roles, READERS);
  if (state === "off" || !(keeps || costs)) redirect("/");
  const on = state === "on";
  return { ...session, state, costs, keeps: on && keeps, office: on && hasAnyRole(roles, MANAGER) };
}

/** The same for pages where only the office works, such as writing an order. */
export async function requireStockOffice(): Promise<Session & StockAccess> {
  const access = await requireStockPage();
  if (!access.office) redirect("/stock");
  return access;
}
