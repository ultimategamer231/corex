"use client";

import type { DemoAccount } from "@corex/core/demo";
import { cn } from "@corex/ui/lib/utils";
import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import type { EnterDemo } from "../demo";
import { isLeaving } from "../leaving";
import { RoleIcon } from "./role-icon";

type Props = {
  accounts: DemoAccount[];
  /** Signs in as one of the accounts and opens the app. */
  enter: EnterDemo;
  /** Highlighted by an older `?role=` link. */
  selected?: string;
  /** The page to open afterwards. */
  next?: string;
};

/** Demo sign-in: one card per role; one click signs in (SPEC.md 11.2). */
export function DemoLogins({ accounts, enter, selected, next }: Props) {
  const [pending, startTransition] = useTransition();
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  // The card says "Signing in..." until the next page is on the screen.
  const busy = pending || leaving ? chosen : null;

  function logIn(account: DemoAccount) {
    if (busy) return;
    setChosen(account.slug);
    setError(null);
    startTransition(async () => {
      try {
        const result = await enter(account.slug, next);
        if (result.status === "error") setError(result.message ?? "That did not work. Try again.");
      } catch (failure) {
        if (isLeaving(failure)) setLeaving(true);
        else setError("The demo could not be reached. Check your internet and try again.");
      }
    });
  }

  return (
    <section aria-labelledby="demo-logins-title" className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1
          id="demo-logins-title"
          className="font-display text-[clamp(24px,2.6vw,32px)] font-bold tracking-[-0.02em]"
        >
          Who would you like to be?
        </h1>
        <p className="text-[15px] text-muted">One click and you are in.</p>
      </div>
      {error ? (
        <p role="alert" className="rounded-lg bg-danger-subtle px-4 py-3 text-[15px] text-danger">
          {error}
        </p>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2">
        {accounts.map((a) => (
          <li key={a.slug}>
            {/* The button covers the whole card; its name is just "Log in as <role>". */}
            <div
              className={cn(
                "relative flex h-full min-h-[76px] items-start gap-3.5 rounded-xl border bg-background p-4 transition-[background-color,border-color,opacity,transform] duration-150 ease-out focus-within:border-primary hover:border-primary hover:bg-surface has-[button:active]:scale-[0.98]",
                a.slug === selected || a.slug === busy
                  ? "border-primary bg-surface"
                  : "border-border",
                busy !== null && busy !== a.slug && "opacity-60",
              )}
            >
              <button
                type="button"
                onClick={() => logIn(a)}
                disabled={busy !== null && busy !== a.slug}
                aria-busy={busy === a.slug}
                aria-describedby={a.summary ? `demo-role-${a.slug}` : undefined}
                className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="sr-only">Log in as {a.label}</span>
              </button>
              <span
                aria-hidden="true"
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-tint text-primary [&_svg]:size-5"
              >
                <RoleIcon slug={a.slug} />
              </span>
              <span className="pointer-events-none flex min-w-0 flex-col gap-0.5">
                <span aria-hidden="true" className="font-display text-[17px] font-bold text-ink">
                  {a.label}
                </span>
                {busy === a.slug ? (
                  <span
                    role="status"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary"
                  >
                    <Loader2
                      aria-hidden="true"
                      className="size-4 animate-spin motion-reduce:animate-none"
                    />
                    Signing in...
                  </span>
                ) : a.summary ? (
                  <span id={`demo-role-${a.slug}`} className="text-sm leading-snug text-muted">
                    {a.summary}
                  </span>
                ) : null}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
