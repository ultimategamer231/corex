import type { Session as ProductSession } from "@corex/product/server";
import { product } from "./product";
import type { ClinicDb } from "./supabase";

export type Session = ProductSession<ClinicDb>;

export const { getSession, requireRoles, memberHas } = product;
