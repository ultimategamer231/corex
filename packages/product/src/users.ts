import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ActionError } from "./errors";

/** A temporary password that meets the sign-in rules (upper, lower, digit, 8+). */
export function temporaryPassword(): string {
  const body = randomBytes(9).toString("base64url").replace(/[-_]/g, "x");
  return `Cx${body}7`;
}

export type NewMember<Role extends string = string> = {
  email: string;
  displayName: string;
  role: Role;
};

/**
 * Creates a sign-in for a new member (SPEC.md 5.3: no public sign-up). The auth user
 * is created with the service role (`admin`); the membership row is written as the
 * signed-in administrator (`db`), so row-level security and the one-email-per-client
 * rule still apply.
 */
export async function createMemberUser(
  db: SupabaseClient,
  admin: SupabaseClient,
  input: NewMember,
): Promise<{ userId: string; password: string }> {
  const password = temporaryPassword();
  const created = await admin.auth.admin.createUser({
    email: input.email,
    password,
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    throw new ActionError(
      /already|exists|registered/i.test(created.error?.message ?? "")
        ? "An account with this email already exists. Use a different email address."
        : "The account could not be created. Try again.",
    );
  }
  const userId = created.data.user.id;
  const { error } = await db
    .from("memberships")
    .insert({ user_id: userId, role: input.role, display_name: input.displayName });
  if (error) {
    await admin.auth.admin.deleteUser(userId);
    throw new ActionError(
      error.message.includes("another organization")
        ? error.message
        : "The membership could not be saved.",
    );
  }
  return { userId, password };
}
