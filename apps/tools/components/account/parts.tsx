"use client";

import { cn } from "@corex/ui/lib/utils";
import { CircleAlert, MailX } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { troubles } from "@/content/account";
import type { AnswerState } from "@/lib/account";

/** The answer about news. It is empty at first, and the account works without it. */
export function NewsTick({
  on,
  onChange,
  children = "You can leave this empty. The account works the same.",
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  children?: ReactNode;
}) {
  return (
    <label className="grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 rounded-xl border border-border px-3.5 py-3 has-[:focus-visible]:border-primary">
      <input
        type="checkbox"
        name="news"
        checked={on}
        onChange={(event) => onChange(event.target.checked)}
        className="row-span-2 mt-0.5 size-6 accent-primary"
      />
      <span className="font-semibold">Send me tips and news from Corex</span>
      <span className="mt-0.5 text-[15px] leading-snug text-ink-soft">{children}</span>
    </label>
  );
}

/** What went wrong and what to do now. */
export function Trouble({ state, children }: { state: AnswerState; children?: ReactNode }) {
  const trouble = troubles[state] ?? troubles.off;
  const Icon = state === "full" || state === "mail" ? MailX : CircleAlert;
  // A limit is nobody's mistake, so it is not shown as one.
  const calm = state === "full" || state === "offline" || state === "often";
  return (
    <div
      role="alert"
      className={cn(
        "rounded-xl p-4 text-[15px] leading-relaxed",
        calm ? "bg-warning-subtle" : "border border-notice-border bg-notice-subtle",
      )}
    >
      <p className="flex items-center gap-2 font-bold text-warning">
        <Icon className="size-5 shrink-0" aria-hidden="true" />
        {trouble?.title}
      </p>
      <p className="mt-1.5">
        {trouble?.text} {children}
      </p>
    </div>
  );
}

const NEXT_CODE = 60_000;

/** Counts down to the next code; only then it can be asked for. */
export function NewCode({
  sentAt,
  busy,
  className,
  onAsk,
}: {
  sentAt: number;
  busy: boolean;
  className: string;
  onAsk: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const left = Math.min(60, Math.ceil((sentAt + NEXT_CODE - now) / 1000));
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [left, now]);
  return (
    <>
      <p className="mt-1 text-[15px] text-ink-soft">
        Look in Spam or Promotions first.
        {left > 0 ? (
          <>
            {" "}
            You can ask for a new code in <span className="tabular-nums">{left}</span>{" "}
            {left === 1 ? "second" : "seconds"}.
          </>
        ) : null}
      </p>
      {left > 0 ? null : (
        <button type="button" disabled={busy} className={cn(className, "mr-6")} onClick={onAsk}>
          Send me a new code
        </button>
      )}
    </>
  );
}
