import { cn } from "@corex/ui/lib/utils";
import { CircleAlert, CircleCheck, Clock } from "lucide-react";
import type * as React from "react";

const LOOK = {
  /** In the books, done. */
  done: ["bg-tint text-primary", CircleCheck],
  /** Waits for somebody. */
  waits: ["bg-warning-subtle text-warning", Clock],
  /** Somebody has to look at it. */
  wrong: ["bg-danger-subtle text-danger", CircleAlert],
  quiet: ["bg-surface-muted text-ink-soft", null],
} as const;

/** The state of something: a color, a sign and always a word. */
export function State({
  look,
  children,
  className,
}: {
  look: keyof typeof LOOK;
  children: React.ReactNode;
  className?: string;
}) {
  const [colors, Icon] = LOOK[look];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1 text-[13px] leading-[1.3] font-semibold whitespace-nowrap",
        colors,
        className,
      )}
    >
      {Icon ? <Icon className="size-3.5 shrink-0" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
