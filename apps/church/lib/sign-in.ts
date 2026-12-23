import { createSignIn } from "@corex/product/sign-in";
import { demoInstance } from "./demo";
import { openDemoMember } from "./demo-member";
import { getAdminSupabase, getSupabase } from "./supabase";

export const auth = createSignIn({
  getSupabase,
  getAdminSupabase,
  demoInstance,
  openGuest: openDemoMember,
  place: "church",
  devPort: 3012,
});
