import "server-only";
import { AuthError, requireMember, SESSION_HOURS } from "@corex/core/auth";
import { demoAllows } from "@corex/product/demo";
import { productEnv } from "@corex/product/env";
import { whyNotSaved } from "@corex/product/subscription";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { z } from "zod";
import { hasAnyRole, RECORDERS } from "../roles";
import { sameOrigin } from "../same-origin";
import type { Session } from "../session";
import { getAdminSupabase, getSupabase } from "../supabase";

/** The secret of a device that keeps the books. Scripts in the page cannot read it. */
const COOKIE = "corex-books";

export const deviceSecret = async () => (await cookies()).get(COOKIE)?.value ?? null;

export async function setDeviceSecret(secret: string) {
  (await cookies()).set(COOKIE, secret, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 400 * 24 * 60 * 60,
  });
}

export const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

type Ask<T> = { body: T; session: Session; secret: string };
type Options<T> = {
  /** For work of somebody who may not work here any more (OFF-03); otherwise they get a 403. */
  withoutAccess?: (body: T, userId: string) => Promise<Response>;
  /** False for reading, which goes on when the subscription ended. */
  writes?: boolean;
  /** For the Owner, who opens the backup file of a device in any browser. */
  anyBrowser?: boolean;
};

/**
 * What every address for a device checks: the page it comes from, the person and their access
 * now, the subscription, and the demo's limit. These are addresses of their own and not server
 * actions: a device that was offline while a new version came must still be able to send.
 * 401: sign in again. 404: this browser is no device. 410: a device that was closed.
 */
export async function askedByDevice<T>(
  request: Request,
  schema: z.ZodType<T>,
  handle: (ask: Ask<T>) => Promise<Response>,
  { withoutAccess, writes = true, anyBrowser = false }: Options<T> = {},
): Promise<Response> {
  if (!sameOrigin(request)) return answer(null, 403);
  const read = schema.safeParse(await request.json().catch(() => null));
  if (!read.success) return answer({ message: "bad request" }, 400);
  const supabase = await getSupabase();
  let session: Session;
  try {
    const member = await requireMember(supabase as unknown as Parameters<typeof requireMember>[0], {
      sessionHours: SESSION_HOURS.finance,
    });
    session = { supabase, member };
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    if (error.status === 401) return answer(null, 401);
    const { data } = await supabase.auth.getUser();
    if (!data.user || !withoutAccess || !(await lostAccess(data.user.id))) return answer(null, 403);
    return withoutAccess(read.data, data.user.id);
  }
  if (!hasAnyRole(session.member.roles, RECORDERS)) return answer(null, 403);
  const stop = writes ? await whyNotSaved() : null;
  if (stop) return answer({ message: stop }, 409);
  if (writes && productEnv().demo) {
    const db = supabase as unknown as SupabaseClient;
    if (!(await demoAllows(db, "demo_write_allowed"))) return answer(null, 429);
  }
  const secret = await deviceSecret();
  if (!secret && !anyBrowser) return answer(null, 404);
  return handle({ body: read.data, session, secret: secret ?? "" });
}

/** Sure that nobody gave them access: a database that did not answer is no proof. */
async function lostAccess(userId: string): Promise<boolean> {
  const { data, error } = await getAdminSupabase()
    .from("memberships")
    .select("role")
    .eq("user_id", userId)
    .eq("status", "active");
  return !error && data.length === 0;
}

/** The device was closed, refused, or is not known any more. */
export const deviceGone = (error: { code?: string; details?: string | null } | null) =>
  error?.details === "device_blocked";
