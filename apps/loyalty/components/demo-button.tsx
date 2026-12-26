"use client";

import type { FormState } from "@corex/product/form-state";
import { isLeaving } from "@corex/product/leaving";
import { Button, type ButtonProps } from "@corex/ui/components/button";
import { Loader2 } from "lucide-react";
import type * as React from "react";
import { useState, useTransition } from "react";

/** A button of the public demo: runs one of app/demo-actions.ts and says what went wrong. */
export function DemoButton({
  action,
  icon,
  children,
  errorClassName = "text-danger",
  ...button
}: {
  action: () => Promise<FormState>;
  icon?: React.ReactNode;
  errorClassName?: string;
} & Omit<ButtonProps, "onClick" | "asChild">) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Button
        {...button}
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              const result = await action();
              if (result.status === "error") setError(result.message ?? "That did not work.");
            } catch (failure) {
              if (!isLeaving(failure))
                setError("The demo could not be reached. Check your internet and try again.");
            }
          });
        }}
      >
        {pending ? (
          <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
        ) : (
          icon
        )}
        {children}
      </Button>
      {error ? (
        <p role="alert" className={`w-full text-sm font-medium ${errorClassName}`}>
          {error}
        </p>
      ) : null}
    </>
  );
}
