import type { Session as ProductSession } from "@corex/product/server";
import { product } from "./product";
import type { HotelDb } from "./supabase";

export type Session = ProductSession<HotelDb>;

export const { getSession, requireRoles, memberHas } = product;
