// Sign-in, sign-out and password reset (SPEC.md 5.3), the same in every product. Each
// app's app/(auth)/actions.ts exposes these as server actions.
import { safeRedirectPath } from "@corex/core/auth";
import { type DemoInstance, demoRoleFor, reportDemoVisit } from "@corex/core/demo";
import type { SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after, type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { DEMO_DISABLED, demoAllows } from "./demo";
import { fieldErrorsOf } from "./errors";
import { formObject } from "./fields";
import type { FormState } from "./form-state";

type Options = {
  getSupabase: () => Promise<unknown>;
  getAdminSupabase: () => unknown;
  /** The public demo this instance is, or null. */
  demoInstance: () => DemoInstance | null;
  /** What the member belongs to, in messages: "school" or "organization". */
  place: string;
  /** Port of the local development server, for reset links when APP_URL is not set. */
  devPort: number;
};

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
   * Demo only: 10 sign-in attempts per IP address per 15 minutes (SPEC.md 11.3). The
   * counter lives in the demo schema and is updated with the service-role key.
   */
  async function demoLoginAllowed(): Promise<boolean> {
    const forwarded = (await headers()).get("x-forwarded-for");
    const ip = forwarded?.split(",")[0]?.trim() || "unknown";
    const admin = options.getAdminSupabase() as SupabaseClient;
    return demoAllows(admin, "demo_rate_hit", {
      p_key: `login:${ip}`,
      p_limit: 10,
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
    if (demo && !(await demoLoginAllowed())) {
      return {
        status: "error",
        message: "Too many sign-in attempts. Wait 15 minutes and try again.",
      };
    }
    const supabase = await client();
    const { error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });
    if (error) return { status: "error", message: "The email or password is not correct." };

    // A valid login without an active membership here is refused (SPEC.md 5.3).
    const { error: loginError } = await supabase.rpc("log_login");
    if (loginError) {
      await supabase.auth.signOut();
      return { status: "error", message: `This account does not have access to this ${place}.` };
    }
    // Public demos count sign-ins per demo and role in Corex Admin (no visitor details).
    const role = demo ? demoRoleFor(demo, parsed.data.email) : null;
    if (demo && role) after(() => reportDemoVisit(demo.name, role));
    // Only same-site paths are followed after sign-in.
    redirect(safeRedirectPath(parsed.data.next));
  }

  async function signOut(): Promise<void> {
    const supabase = await client();
    await supabase.auth.signOut();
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

  return { signIn, signOut, requestPasswordReset, updatePassword, authCallback };
}
