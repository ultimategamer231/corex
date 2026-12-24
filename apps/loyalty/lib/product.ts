import { createProduct } from "@corex/product/server";
import type { Role } from "./roles";
import type { LoyaltyDb } from "./supabase";

/** This app's server side: sessions, roles, form actions and offline sync (packages/product). */
export const product = createProduct<LoyaltyDb, Role>({ app: "loyalty" });
