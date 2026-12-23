import { createProduct } from "@corex/product/server";
import type { Role } from "./roles";
import type { SchoolDb } from "./supabase";

/** This app's server side: sessions, roles, form actions and offline sync (packages/product). */
export const product = createProduct<SchoolDb, Role>({ app: "school" });
