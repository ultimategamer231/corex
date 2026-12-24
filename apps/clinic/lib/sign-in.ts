import { createSignIn } from "@corex/product/sign-in";
import { demoInstance } from "./demo";
import { getAdminSupabase, getSupabase } from "./supabase";

export const auth = createSignIn({
  getSupabase,
  getAdminSupabase,
  demoInstance,
  // The demo's patient has no account: the booking page is theirs.
  openGuest: () => Promise.resolve("/book"),
  place: "organization",
  devPort: 3002,
});
