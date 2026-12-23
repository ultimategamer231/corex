"use client";

import { cn } from "@corex/ui/lib/utils";
import { useOptimistic, useState, useTransition } from "react";
import { setAvailable } from "@/app/(app)/menu/actions";

/** On the menu today, or sold out. Saved at once. */
export function AvailableSwitch({
  id,
  name,
  available,
}: {
  id: string;
  name: string;
  available: boolean;
}) {
  const [shown, setShown] = useOptimistic(available);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col">
      <button
        type="button"
        role="switch"
        aria-checked={shown}
        aria-label={`${name} is available today`}
        aria-busy={pending}
        onClick={() => {
          startTransition(async () => {
            setShown(!shown);
            setError(null);
            const result = await setAvailable(id, !shown).catch(() => null);
            if (result?.status !== "success")
              setError(result?.message ?? "That did not work. Try again.");
          });
        }}
        className="inline-flex min-h-11 items-center gap-2.5 text-sm font-semibold whitespace-nowrap"
      >
        <span
          aria-hidden="true"
          className={cn(
            "inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors",
            shown ? "bg-primary" : "bg-border-strong",
          )}
        >
          <span
            className={cn(
              "size-5 rounded-full bg-white transition-transform motion-reduce:transition-none",
              shown && "translate-x-4",
            )}
          />
        </span>
        <span className={shown ? "text-ink" : "text-muted"}>
          {shown ? "Available" : "Sold out"}
        </span>
      </button>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
