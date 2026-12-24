import { createSignIn } from "@corex/product/sign-in";
import { demoInstance } from "./demo";
import { openDemoGuest } from "./demo-guest";
import { getAdminSupabase, getSupabase } from "./supabase";

export const auth = createSignIn({
  getSupabase,
  getAdminSupabase,
  demoInstance,
  openGuest: openDemoGuest,
  place: "business",
  devPort: 3010,
});
