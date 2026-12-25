// The server side every product app is built on: the signed-in client, the session and
// role checks, form actions and offline sync. Each app calls `createProduct` once, in
// its lib/product.ts, with its own database type and roles.
import {
  type AuthClient,
  AuthError,
  type CurrentMember,
  requireMember,
  SESSION_HOURS,
} from "@corex/core/auth";
import { type ItemHandler, receiveOutboxItem, SyncError } from "@corex/core/offline/server";
import type { SyncResponse } from "@corex/core/offline/transport";
import { loadSettings, type OrgSettings, type SettingsClient } from "@corex/core/settings";
import { type CookieStore, createServerSupabase } from "@corex/core/supabase/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import type { z } from "zod";
import { DEMO_DISABLED, demoAllows } from "./demo";
import { productEnv } from "./env";
import { ActionError, type DbError, dbMessage, fieldErrorsOf } from "./errors";
import { formObject } from "./fields";
import type { FormState } from "./form-state";
import { requireNotClosed, whyNotSaved } from "./subscription";
import { createMemberUser, type NewMember } from "./users";

export type ProductApp = keyof typeof SESSION_HOURS;

export type Session<Db> = { supabase: Db; member: CurrentMember };

/** `formData` gives handlers the raw form, for file inputs. */
export type ActionContext<Db> = Session<Db> & { formData: FormData };

export type ActionOptions<T, Role extends string> = {
  roles: readonly Role[];
  schema: z.ZodType<T>;
  revalidate?: string[];
  /** Turned off on the public demos: settings, users, roles (SPEC.md 11.3). */
  demoBlocked?: boolean;
};

/** What a sync handler can use; the checks throw a message shown next to the record. */
export type SyncContext<Db, Role extends string> = Session<Db> & {
  /** Refuses a member whose current roles cannot save this record. */
  allowed: (roles: readonly Role[]) => void;
  parse: <T>(schema: z.ZodType<T>, payload: unknown) => T;
  /** The outcome of an insert that ignores duplicates and selects the new rows. */
  stored: (result: { data: unknown[] | null; error: DbError | null }) => "created" | "exists";
};

const hasAny = (roles: readonly string[], allowed: readonly string[]) =>
  allowed.some((r) => roles.includes(r));

/** Demo only: 60 writes per user per minute (SPEC.md 11.3). */
const demoWriteAllowed = (db: SupabaseClient) => demoAllows(db, "demo_write_allowed");

/**
 * `Db` is the app's typed client. Every schema of a product has the same shape, so the
 * types generated from its template schema apply whatever this instance's schema is
 * called; that is why the untyped clients below are read as `Db`.
 */
export function createProduct<Db, Role extends string>({
  app,
  requestHeaders,
}: {
  app: ProductApp;
  /** What else the database should know about this request, from its cookies. */
  requestHeaders?: (cookies: CookieStore) => Record<string, string>;
}) {
  const untyped = (db: Db) => db as unknown as SupabaseClient;
  const memberOf = (db: Db) =>
    requireMember(db as unknown as AuthClient, { sessionHours: SESSION_HOURS[app] });

  /** Supabase as the signed-in user: row-level security applies (CORE-02). */
  async function getSupabase(): Promise<Db> {
    // Reading cookies first makes every page that uses this render per request,
    // so the instance's environment is read at request time, never at build time.
    const store = await cookies();
    return createServerSupabase(productEnv(), store, requestHeaders?.(store)) as unknown as Db;
  }

  /**
   * Service-role client for creating users and storing files (SPEC.md 5.3). Server
   * only: callers must have checked the member's role first. Never pass it to the browser.
   */
  function getAdminSupabase(): Db {
    const env = productEnv();
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set for this instance");
    return createClient(env.supabaseUrl, key, {
      db: { schema: env.schema },
      auth: { autoRefreshToken: false, persistSession: false },
    }) as unknown as Db;
  }

  /**
   * The signed-in member for this request. Signed out or past the product's session
   * length (SPEC.md 5.3): back to the login page. Not an active member: the login page
   * explains. A closed system (subscription.ts): the page that says so. Cached per request.
   */
  const getSession = cache(async (): Promise<Session<Db>> => {
    const supabase = await getSupabase();
    let member: CurrentMember;
    try {
      member = await memberOf(supabase);
    } catch (error) {
      if (error instanceof AuthError) {
        redirect(error.status === 401 ? "/login?reason=signed-out" : "/login?reason=no-access");
      }
      throw error;
    }
    await requireNotClosed();
    return { supabase, member };
  });

  /** The session when the member holds one of `roles`; other members get a 404. */
  async function requireRoles(roles: readonly Role[]): Promise<Session<Db>> {
    const session = await getSession();
    if (!hasAny(session.member.roles, roles)) notFound();
    return session;
  }

  function memberHas(member: CurrentMember, roles: readonly Role[]): boolean {
    return hasAny(member.roles, roles);
  }

  /** The organization's settings row (CORE-01), loaded once per request. */
  const getSettings = cache(async (): Promise<OrgSettings> => {
    const { supabase } = await getSession();
    const settings = await loadSettings(supabase as unknown as SettingsClient);
    if (!settings) throw new Error("This organization has no settings row; run provisioning.");
    return settings;
  });

  async function letterhead() {
    const s = await getSettings();
    return {
      orgName: s.orgName,
      address: s.address,
      phone: s.phone,
      email: s.email,
      letterheadText: s.letterheadText,
    };
  }

  /**
   * Runs a server action: checks the session and role (CORE-02; row-level security
   * checks again), validates the form, runs `handler`, revalidates and reports. On a
   * public demo it also applies the demo restrictions and write limit.
   */
  async function runAction<T>(
    formData: FormData,
    options: ActionOptions<T, Role>,
    handler: (data: T, ctx: ActionContext<Db>) => Promise<string | FormState | void>,
  ): Promise<FormState> {
    const supabase = await getSupabase();
    let member: CurrentMember;
    try {
      member = await memberOf(supabase);
    } catch (error) {
      if (error instanceof AuthError) return { status: "error", message: error.message };
      throw error;
    }
    if (!hasAny(member.roles, options.roles)) {
      return { status: "error", message: "Your role cannot do this." };
    }
    const stop = await whyNotSaved();
    if (stop) return { status: "error", message: stop };
    const { demo } = productEnv();
    if (demo && options.demoBlocked) return { status: "error", message: DEMO_DISABLED };

    const parsed = options.schema.safeParse(formObject(formData));
    if (!parsed.success) {
      return {
        status: "error",
        message: "Please check the highlighted fields.",
        fieldErrors: fieldErrorsOf(parsed.error.issues),
      };
    }
    if (demo && !(await demoWriteAllowed(untyped(supabase)))) {
      return {
        status: "error",
        message: "Too many changes in a short time. Wait a minute and try again.",
      };
    }
    try {
      const result = await handler(parsed.data, { supabase, member, formData });
      for (const path of options.revalidate ?? []) revalidatePath(path, "layout");
      if (typeof result === "string") return { status: "success", message: result };
      return result ?? { status: "success", message: "Saved." };
    } catch (error) {
      if (error instanceof ActionError) return { status: "error", message: error.message };
      throw error;
    }
  }

  /**
   * Stores one record saved on a device while offline (SPEC.md 10.2). The member's
   * current access is checked for every item, so someone suspended while offline cannot
   * sync (OFF-03); handlers insert with the record's own id and ignore one that is
   * already there (OFF-02).
   */
  async function receiveSync(
    form: FormData,
    handlersFor: (ctx: SyncContext<Db, Role>) => Record<string, ItemHandler>,
    /** False: do not send the whole open page back with the answer to every record. */
    { revalidate = true }: { revalidate?: boolean } = {},
  ): Promise<SyncResponse> {
    const supabase = await getSupabase();
    let member: CurrentMember;
    try {
      member = await memberOf(supabase);
    } catch (error) {
      if (error instanceof AuthError) return { status: "error", message: error.message };
      throw error;
    }
    // The record stays on the device and can be sent once the system is open again.
    const stop = await whyNotSaved();
    if (stop) return { status: "error", message: `${stop} This record stays on this device.` };
    if (productEnv().demo && !(await demoWriteAllowed(untyped(supabase)))) {
      return {
        status: "error",
        message: "Too many changes in a short time. Try again in a minute.",
      };
    }
    const handlers = handlersFor({
      supabase,
      member,
      allowed: (roles) => {
        if (!hasAny(member.roles, roles)) throw new SyncError("Your role cannot save this record.");
      },
      parse: (schema, payload) => {
        const parsed = schema.safeParse(payload);
        if (!parsed.success) {
          throw new SyncError(parsed.error.issues[0]?.message ?? "Some values are not valid.");
        }
        return parsed.data;
      },
      stored: (result) => {
        if (result.error) throw new SyncError(dbMessage(result.error));
        return (result.data?.length ?? 0) > 0 ? "created" : "exists";
      },
    });
    const result = await receiveOutboxItem(form, handlers);
    if (revalidate && result.status === "created") revalidatePath("/", "layout");
    return result;
  }

  return {
    getSupabase,
    getAdminSupabase,
    getSession,
    requireRoles,
    memberHas,
    getSettings,
    letterhead,
    runAction,
    receiveSync,
    /** Creates a sign-in and its membership; see `createMemberUser` in ./users. */
    createMemberUser: (db: Db, input: NewMember<Role>) =>
      createMemberUser(untyped(db), untyped(getAdminSupabase()), input),
  };
}
