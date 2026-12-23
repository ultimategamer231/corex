import { createSignIn } from "@corex/product/sign-in";
import { demoInstance } from "./demo";
import { getAdminSupabase, getSupabase } from "./supabase";

export const auth = createSignIn({
  getSupabase,
  getAdminSupabase,
  demoInstance,
  place: "organization",
  devPort: 3003,
});
