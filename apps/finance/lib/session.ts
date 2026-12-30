import type { Session as ProductSession } from "@corex/product/server";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { rows } from "@corex/product/queries";
import { product } from "./product";
import { hasAnyRole, isReader, type Role } from "./roles";
import type { FinanceDb } from "./supabase";

export type Session = ProductSession<FinanceDb>;

export const { memberHas } = product;

/**
 * The signed-in member. After their last day an outside accountant is nobody here: the database
 * shows them nothing, and the login page says that they have no access.
 */
export const getSession = cache(async (): Promise<Session> => {
  const session = await product.getSession();
  if (isReader(session.member.roles) && !rows(await session.supabase.rpc("is_member")))
    redirect("/login?reason=no-access");
  return session;
});

/** The session when the member holds one of `roles`; other members get a 404. */
export async function requireRoles(roles: readonly Role[]): Promise<Session> {
  const session = await getSession();
  if (!hasAnyRole(session.member.roles, roles)) notFound();
  return session;
}
