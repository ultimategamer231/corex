import type { Session as ProductSession } from "@corex/product/server";
import { product } from "./product";
import type { ChurchDb } from "./supabase";

export type Session = ProductSession<ChurchDb>;

export const { getSession, requireRoles, memberHas } = product;
