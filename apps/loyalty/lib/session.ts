import type { Session as ProductSession } from "@corex/product/server";
import { product } from "./product";
import type { LoyaltyDb } from "./supabase";

export type Session = ProductSession<LoyaltyDb>;

export const { getSession, requireRoles, memberHas } = product;
