import type { Session as ProductSession } from "@corex/product/server";
import { product } from "./product";
import type { SchoolDb } from "./supabase";

export type Session = ProductSession<SchoolDb>;

export const { getSession, requireRoles, memberHas } = product;
