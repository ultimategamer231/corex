"use client";

import { useFormResult } from "@/components/action-form";
import type * as React from "react";

/** A box to tick, with what is wrong under it. */
export function Tick({
  name,
  id = name,
  checked,
  children,
}: {
  name: string;
  id?: string;
  checked?: boolean;
  children: React.ReactNode;
}) {
  const error = useFormResult().fieldErrors?.[name];
  return (
    <div>
      <label htmlFor={id} className="flex min-h-11 items-start gap-3 py-1.5">
        <input
          id={id}
          type="checkbox"
          name={name}
          value="yes"
          defaultChecked={checked}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="mt-0.5 size-5 shrink-0 accent-primary"
        />
        <span>{children}</span>
      </label>
      {error ? (
        <p id={`${id}-error`} className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
