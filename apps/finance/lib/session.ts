import type { Session as ProductSession } from "@corex/product/server";
import { product } from "./product";
import type { FinanceDb } from "./supabase";

export type Session = ProductSession<FinanceDb>;

export const { getSession, requireRoles, memberHas } = product;
