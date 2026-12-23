import { cn } from "../lib/utils";
import type { ShellNavItem } from "./types";

/** The count beside a menu entry: what waits there for this person. Nothing at zero. */
export function NavCount({
  waiting,
  className,
}: {
  waiting: ShellNavItem["waiting"];
  className?: string;
}) {
  if (!waiting || waiting.count === 0) return null;
  return (
    <span
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-bold text-accent-foreground tabular-nums",
        className,
      )}
    >
      <span aria-hidden="true">{waiting.count > 99 ? "99+" : waiting.count}</span>
      <span className="sr-only">
        , {waiting.count} {waiting.label}
      </span>
    </span>
  );
}
