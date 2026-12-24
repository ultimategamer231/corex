// Sign-in, sign-out and password reset (SPEC.md 5.3), the same in every product. Each
// app's app/(auth)/actions.ts exposes these as server actions.
import { safeRedirectPath } from "@corex/core/auth";
import {
  DEMO_PASSWORD,
  demoAccount,
  type DemoInstance,
  demoRoleFor,
  reportDemoVisit,
} from "@corex/core/demo";
import type { SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after, type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { DEMO_DISABLED, DEMO_SIGN_INS, demoAllows } from "./demo";
import { fieldErrorsOf } from "./errors";
import { formObject } from "./fields";
import type { FormState } from "./form-state";

type Options = {
  getSupabase: () => Promise<unknown>;
  getAdminSupabase: () => unknown;
  /** The public demo this instance is, or null. */
  demoInstance: () => DemoInstance | null;
  /** Demos whose guests have no sign-in: gives this browser a guest and returns its page. */
  openGuest?: () => Promise<string>;
  /** What the member belongs to, in messages: "school" or "organization". */
  place: string;
  /** Port of the local development server, for reset links when APP_URL is not set. */
  devPort: number;
};

const TOO_MANY: FormState = {
  status: "error",
  message: "Too many sign-ins from this address. Wait 15 minutes and try again.",
};

const NO_ANSWER: FormState = {
  status: "error",
  message: "Sign-in is not answering right now. Wait a moment and try again.",
};

/** The service was down, slow or busy, so its answer says nothing about the person's details. */
function noAnswer(error: { status?: number }): boolean {
  return !error.status || error.status === 429 || error.status >= 500;
}

const signInSchema = z.object({
  email: z.email("Enter your email address"),
  password: z.string().min(1, "Enter your password"),
  next: z.string().optional(),
});

const resetSchema = z.object({ email: z.email("Enter your email address") });

const newPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Use at least 8 characters")
      .regex(/[a-z]/, "Include a lowercase letter")
      .regex(/[A-Z]/, "Include an uppercase letter")
      .regex(/[0-9]/, "Include a number"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    path: ["confirm"],
    message: "The passwords do not match",
  });

export function createSignIn(options: Options) {
  const { demoInstance, place, devPort } = options;
  const client = async () => (await options.getSupabase()) as SupabaseClient;

  /**
   * Demo only: a limited number of sign-ins and role changes per IP address per 15
   * minutes (SPEC.md 11.3), against overload: the password is public, and many phones can
   * share one address. The counter lives in the demo schema and is updated with the
   * service-role key.
   */
  async function demoLoginAllowed(): Promise<boolean> {
    const forwarded = (await headers()).get("x-forwarded-for");
    const ip = forwarded?.split(",")[0]?.trim() || "unknown";
    const admin = options.getAdminSupabase() as SupabaseClient;
    return demoAllows(admin, "demo_rate_hit", {
      p_key: `login:${ip}`,
      p_limit: DEMO_SIGN_INS,
      p_window_seconds: 900,
    });
  }

  async function signIn(formData: FormData): Promise<FormState> {
    const parsed = signInSchema.safeParse(formObject(formData));
    if (!parsed.success) {
      return {
        status: "error",
        message: "Please check the highlighted fields.",
        fieldErrors: fieldErrorsOf(parsed.error.issues),
      };
    }
    const demo = demoInstance();
    if (demo && !(await demoLoginAllowed())) return TOO_MANY;
    return enter(demo, parsed.data);
  }

  /** Signs in and opens the app; returns only when that did not work. */
  async function enter(
    demo: DemoInstance | null,
    who: { email: string; password: string; next?: string },
  ): Promise<FormState> {
    const supabase = await client();
    const { error } = await supabase.auth.signInWithPassword({
      email: who.email,
      password: who.password,
    });
    if (error && noAnswer(error)) return NO_ANSWER;
    if (error) return { status: "error", message: "The email or password is not correct." };

    // A valid login without an active membership here is refused (SPEC.md 5.3).
    const { error: loginError } = await supabase.rpc("log_login");
    if (loginError) {
      await endSession(supabase);
      if (loginError.code !== "42501") return NO_ANSWER;
      return { status: "error", message: `This account does not have access to this ${place}.` };
    }
    // Public demos count sign-ins per demo and role in Corex Admin (no visitor details).
    const role = demo ? demoRoleFor(demo, who.email) : null;
    if (demo && role) after(() => reportDemoVisit(demo.name, role));
    // Only same-site paths are followed after sign-in.
    redirect(safeRedirectPath(who.next));
  }

  /**
   * Public demos only: one click signs a visitor in as a published account, from the
   * sign-in page or the role switcher. It takes the account's slug, never an address or a
   * password, and does nothing outside DEMO_MODE.
   */
  async function enterDemo(slug: unknown, next?: unknown): Promise<FormState> {
    const demo = demoInstance();
    const account = demo ? demoAccount(demo, slug) : null;
    if (!demo || !account) return { status: "error", message: "This role is not available." };
    if (!(await demoLoginAllowed())) return TOO_MANY;
    if (account.guest) {
      if (!options.openGuest) return { status: "error", message: "This role is not available." };
      const page = await options.openGuest();
      after(() => reportDemoVisit(demo.name, account.role));
      redirect(page);
    }
    return enter(demo, {
      email: account.email,
      password: DEMO_PASSWORD,
      next: typeof next === "string" ? next : undefined,
    });
  }

  /**
   * Ends the session. Every visitor of a demo shares its accounts, so there only this
   * browser's session ends; elsewhere the person is signed out on all their devices.
   */
  async function endSession(supabase: SupabaseClient): Promise<void> {
    await supabase.auth.signOut({ scope: demoInstance() ? "local" : "global" });
  }

  async function signOut(): Promise<void> {
    await endSession(await client());
    redirect("/login");
  }

  async function requestPasswordReset(formData: FormData): Promise<FormState> {
    // The demo sends no email (SPEC.md 11.3).
    if (demoInstance()) return { status: "error", message: DEMO_DISABLED };
    const parsed = resetSchema.safeParse(formObject(formData));
    if (!parsed.success) {
      return { status: "error", fieldErrors: { email: "Enter your email address" } };
    }
    const supabase = await client();
    const origin = process.env.APP_URL ?? `http://localhost:${devPort}`;
    await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${origin}/auth/callback?next=/reset-password`,
    });
    // Same answer whether or not the address exists, so accounts cannot be discovered.
    return {
      status: "success",
      message: "If this email has an account, we sent a link to reset the password.",
    };
  }

  async function updatePassword(formData: FormData): Promise<FormState> {
    if (demoInstance()) return { status: "error", message: DEMO_DISABLED };
    const parsed = newPasswordSchema.safeParse(formObject(formData));
    if (!parsed.success) {
      return { status: "error", fieldErrors: fieldErrorsOf(parsed.error.issues) };
    }
    const supabase = await client();
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error?.code === "same_password") {
      return { status: "error", fieldErrors: { password: "This is your current password" } };
    }
    if (error && noAnswer(error)) return NO_ANSWER;
    if (error) {
      return { status: "error", message: "The reset link has expired. Request a new one." };
    }
    redirect("/");
  }

  /** Email links (password reset) land here with a one-time code for a session. */
  async function authCallback(request: NextRequest): Promise<NextResponse> {
    const code = request.nextUrl.searchParams.get("code");
    const target = request.nextUrl.clone();
    target.search = "";
    target.pathname = safeRedirectPath(request.nextUrl.searchParams.get("next"));
    if (code) {
      const supabase = await client();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(target);
    }
    target.pathname = "/login";
    return NextResponse.redirect(target);
  }

  return { signIn, enterDemo, signOut, requestPasswordReset, updatePassword, authCallback };
}
