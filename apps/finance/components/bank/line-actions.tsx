"use client";

import type { ButtonProps } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import {
  enterLine,
  matchLine,
  matchSure,
  takeIn,
  undoMatch,
} from "@/app/(app)/accounts/bank-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import type { Suggestion } from "@/lib/bank/data";
import { words } from "@/words";

const W = words.bank;
const ACTIONS = { matchLine, enterLine, matchSure, undoMatch, takeIn };

/** One button that does one thing; what goes wrong is said under it. */
export function Press({
  action,
  fields,
  children,
  about,
  working = words.buttons.working,
  variant = "secondary",
  size = "sm",
  className,
}: {
  action: keyof typeof ACTIONS;
  fields: Record<string, string>;
  children: string;
  /** For which line, for screen readers. */
  about?: string;
  working?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
}) {
  return (
    <ActionForm
      action={ACTIONS[action]}
      resetOnSuccess={false}
      aria-label={[children, about].filter(Boolean).join(": ")}
      className={cn("max-w-xs gap-2", className)}
    >
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <SubmitButton variant={variant} size={size} pendingLabel={working}>
        {children}
        {about ? <span className="sr-only">{W.forLine(about)}</span> : null}
      </SubmitButton>
    </ActionForm>
  );
}

/** Says yes to a suggestion. */
export function TakeSuggestion({
  id,
  account,
  line,
  about,
  suggestion,
}: {
  id: string;
  account: string;
  line: string;
  about: string;
  suggestion: Suggestion;
}) {
  const match = suggestion.kind === "entry";
  return (
    <Press
      action={match ? "matchLine" : "enterLine"}
      fields={{ id, line, ...(match ? { account, how: "suggested" } : {}), ...suggestion.fields }}
      variant={suggestion.sure ? "primary" : "secondary"}
      working={match ? W.matching : words.buttons.working}
      about={about}
    >
      {match ? W.matchThis : W.enterThis}
    </Press>
  );
}
