import "server-only";
import { randomBytes } from "node:crypto";
import { authDidNotAnswer } from "@corex/core/auth";
import { productEnv } from "@corex/product/env";
import { createClient } from "@supabase/supabase-js";
import { words } from "@/words";
import { must } from "./action";
import { demoInstance } from "./demo";
import { FieldError } from "./entries";
import { getAdminSupabase, type FinanceDb } from "./supabase";

const E = words.closing.errors;

/**
 * Asks the sign-in service whether the password is right, and gives a key for this one action (FIN-34,
 * FIN-36). The database counts wrong tries, and takes the key once, within two minutes. The check has its own
 * connection, so it never touches the session of the person, and it is signed out again at once.
 */
export async function passwordKey(
  db: FinanceDb,
  user: { id: string; password: string },
  action: "open_month" | "close_year" | "approve_run",
  what: string,
): Promise<string> {
  const admin = getAdminSupabase();
  const id = must(
    await admin.rpc("ask_password", { p_user_id: user.id, p_action: action, p_what: what }),
  );
  // The password of a demo is known to everybody; nothing is asked there.
  if (!demoInstance()) {
    const { data } = await db.auth.getUser();
    const email = data.user?.id === user.id ? data.user.email : undefined;
    if (!email || !user.password) throw new FieldError("password", E.passwordAgain);
    const env = productEnv();
    const own = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { error } = await own.auth.signInWithPassword({ email, password: user.password });
    if (authDidNotAnswer(error)) throw new FieldError("password", E.noAnswer);
    if (error) throw new FieldError("password", E.password);
    await own.auth.signOut({ scope: "local" });
  }
  const key = randomBytes(32).toString("base64url");
  const { error } = await admin.rpc("password_was_right", { p_id: id, p_key: key });
  if (error) throw new FieldError("password", E.passwordAgain);
  return key;
}
