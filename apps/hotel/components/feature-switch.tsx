"use client";

import { idleState } from "@corex/product/form-state";
import { cn } from "@corex/ui/lib/utils";
import { useOptimistic, useState, useTransition } from "react";
import { switchFeature } from "@/app/(app)/settings/actions";

/** Switches one feature on or off, at once. */
export function FeatureSwitch({
  id,
  label,
  on,
  disabled = false,
}: {
  id: string;
  label: string;
  on: boolean;
  /** Shown, but cannot be changed: the demo, or a feature that waits for another one. */
  disabled?: boolean;
}) {
  const [shown, setShown] = useOptimistic(on);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex max-w-48 shrink-0 flex-col items-end">
      <button
        type="button"
        role="switch"
        aria-checked={shown}
        aria-label={label}
        aria-busy={pending}
        disabled={disabled}
        onClick={() => {
          startTransition(async () => {
            setShown(!shown);
            setError(null);
            const data = new FormData();
            data.set("id", id);
            data.set("on", String(!shown));
            const result = await switchFeature(idleState, data).catch(() => null);
            if (result?.status !== "success")
              setError(result?.message ?? "That did not work. Try again.");
          });
        }}
        className="inline-flex min-h-11 min-w-11 items-center gap-3 text-sm font-semibold disabled:cursor-default"
      >
        <span className={shown ? "text-primary" : "text-muted"}>{shown ? "On" : "Off"}</span>
        <span
          aria-hidden="true"
          className={cn(
            "inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-150",
            shown ? "bg-primary" : "bg-border-strong",
          )}
        >
          <span
            className={cn(
              "size-6 rounded-full bg-white transition-transform duration-150 motion-reduce:transition-none",
              shown && "translate-x-5",
            )}
          />
        </span>
      </button>
      {error ? (
        <p role="alert" className="text-right text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
