import { Lock } from "lucide-react";
import type * as React from "react";

/** Says who can and cannot see something, where people would look for it. */
export function PrivateNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-3 rounded-xl bg-surface-muted p-4 text-[15px] text-ink-soft">
      <Lock aria-hidden="true" className="mt-0.5 size-[18px] shrink-0 text-primary" />
      <span>{children}</span>
    </p>
  );
}
