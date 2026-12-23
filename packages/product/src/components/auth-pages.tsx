import { DEMO_PASSWORD, type DemoInstance } from "@corex/core/demo";
import { Input } from "@corex/ui/components/input";
import { DemoBanner, DemoSignIn } from "@corex/ui/shell";
import Link from "next/link";
import type * as React from "react";
import { SESSION_HOURS } from "@corex/core/auth";
import { quoteUrl } from "../demo";
import type { FormState } from "../form-state";
import type { ProductApp } from "../server";
import { ActionForm, FormField, SubmitButton } from "./action-form";
import { ClearDevice } from "./clear-device";
import { DemoLogins } from "./demo-logins";
import { OrgHeading } from "./org-heading";

type Action = (previous: FormState, formData: FormData) => Promise<FormState>;

const LINK =
  "inline-flex min-h-11 min-w-11 items-center self-start font-semibold text-primary hover:underline";

/** Sign-in pages: a centered card, or the demo's split screen with role cards. */
export function AuthShell({
  product,
  demo,
  children,
}: {
  product: string;
  demo: DemoInstance | null;
  children: React.ReactNode;
}) {
  if (demo) {
    return (
      <>
        <DemoBanner quoteUrl={quoteUrl(demo)} />
        <DemoSignIn
          orgName={demo.orgName}
          product={product}
          tag={demo.pitch.tag}
          lead={demo.pitch.lead}
          tries={demo.pitch.tries}
        >
          {children}
        </DemoSignIn>
      </>
    );
  }
  return (
    <main
      id="main"
      tabIndex={-1}
      className="flex min-h-dvh items-start justify-center bg-surface px-4 py-12 outline-none md:items-center"
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-background p-6 shadow-pop md:p-8">
        {children}
      </div>
    </main>
  );
}

export type LoginParams = { next?: string; reason?: string; role?: string };

export function SignInForm({
  app,
  product,
  noAccess,
  demo,
  params,
  signIn,
}: {
  app: ProductApp;
  product: string;
  /** Shown to someone signed in without an active membership here. */
  noAccess: string;
  demo: DemoInstance | null;
  params: LoginParams;
  signIn: Action;
}) {
  const { next, reason, role } = params;
  const notice =
    reason === "signed-out"
      ? `Please sign in to continue. Sessions end after ${SESSION_HOURS[app]} hours.`
      : reason === "no-access"
        ? noAccess
        : undefined;
  // On a public demo the website can preselect a role with ?role=<slug>.
  const preselected = demo?.accounts.find((a) => a.slug === role);
  return (
    <div className="flex flex-col gap-6">
      {/* The session ended: records and pages kept on this device are removed (SPEC.md 10.2). */}
      {reason === "signed-out" ? <ClearDevice app={app} /> : null}
      {demo ? (
        <>
          <DemoLogins
            accounts={demo.accounts}
            password={DEMO_PASSWORD}
            emailId="email"
            passwordId="password"
            selected={preselected?.slug}
          />
          {notice ? <p className="text-[15px] text-ink-soft">{notice}</p> : null}
          <p className="flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
            or sign in with an email and password
          </p>
        </>
      ) : (
        <>
          <OrgHeading product={product} />
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-bold">Sign in</h1>
            {notice ? <p className="text-[15px] text-ink-soft">{notice}</p> : null}
          </div>
        </>
      )}
      <ActionForm action={signIn} resetOnSuccess={false} aria-label="Sign in">
        <input type="hidden" name="next" value={next ?? ""} />
        <FormField name="email" label="Email" id="email" required>
          <Input type="email" autoComplete="email" defaultValue={preselected?.email} />
        </FormField>
        <FormField name="password" label="Password" id="password" required>
          <Input
            type="password"
            autoComplete="current-password"
            defaultValue={preselected ? DEMO_PASSWORD : undefined}
          />
        </FormField>
        <SubmitButton variant={demo ? "primary" : "accent"} size="lg" pendingLabel="Signing in...">
          Sign in
        </SubmitButton>
      </ActionForm>
      {demo ? null : (
        <Link href="/forgot-password" className={LINK}>
          Forgot your password?
        </Link>
      )}
    </div>
  );
}

export function ForgotPasswordForm({ action }: { action: Action }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">Reset your password</h1>
        <p className="text-[15px] text-ink-soft">
          We will email you a link to choose a new password.
        </p>
      </div>
      <ActionForm action={action} aria-label="Reset password">
        <FormField name="email" label="Email" required>
          <Input type="email" autoComplete="email" />
        </FormField>
        <SubmitButton pendingLabel="Sending...">Send reset link</SubmitButton>
      </ActionForm>
      <Link href="/login" className={LINK}>
        Back to sign in
      </Link>
    </div>
  );
}

export function NewPasswordForm({ action }: { action: Action }) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Choose a new password</h1>
      <ActionForm action={action} resetOnSuccess={false} aria-label="New password">
        <FormField
          name="password"
          label="New password"
          hint="At least 8 characters with upper and lower case letters and a number."
          required
        >
          <Input type="password" autoComplete="new-password" />
        </FormField>
        <FormField name="confirm" label="Repeat the new password" required>
          <Input type="password" autoComplete="new-password" />
        </FormField>
        <SubmitButton>Save password</SubmitButton>
      </ActionForm>
    </div>
  );
}
