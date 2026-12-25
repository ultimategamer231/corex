import { createProduct } from "@corex/product/server";
import type { Role } from "./roles";
import type { HotelDb } from "./supabase";

/** This app's server side: sessions, roles, form actions and offline sync (packages/product). */
export const product = createProduct<HotelDb, Role>({ app: "hotel" });
