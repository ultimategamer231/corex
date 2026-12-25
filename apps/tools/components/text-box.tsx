"use client";

import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import type { ReactNode } from "react";
import type { Box } from "@/lib/invoice/boxes";

/**
 * One box of a document in a form. Its value, its length and its keyboard come from the
 * document itself; `data-box` is its name, so that the cursor can be sent there.
 */
export function TextBox({
  box,
  onChange,
  onLeave,
  label,
  optional,
  hint,
  error,
  className,
  input,
  bare,
  placeholder,
  rows = 2,
  keyboard,
  fill = "off",
}: {
  box: Box;
  onChange: (value: string) => void;
  onLeave?: () => void;
  label?: ReactNode;
  optional?: boolean;
  hint?: ReactNode;
  error?: string;
  className?: string;
  /** More for the input itself. */
  input?: string;
  /** Without a label in sight, in a table that has its own titles. */
  bare?: string;
  placeholder?: string;
  /** The height of a box with several lines. */
  rows?: number;
  keyboard?: "tel" | "email" | "url";
  /** What the phone may fill in by itself, such as "name". */
  fill?: string;
}) {
  const common = {
    "data-box": box.name,
    maxLength: box.longest,
    value: box.value,
    placeholder,
    autoComplete: fill,
    onBlur: onLeave,
  } as const;
  const control = box.lines ? (
    <Textarea
      rows={rows}
      className={cn("min-h-12", input)}
      onChange={(event) => onChange(event.target.value)}
      {...common}
    />
  ) : (
    <Input
      type={box.type === "date" ? "date" : "text"}
      inputMode={box.type === "number" ? "decimal" : keyboard}
      className={cn("min-h-12", box.type === "number" && "tabular-nums", input)}
      onChange={(event) => onChange(event.target.value)}
      aria-label={bare}
      aria-invalid={bare && error ? true : undefined}
      {...common}
    />
  );
  if (bare) return control;
  return (
    <Field
      name={box.name.replace(/\W/g, "-")}
      label={
        <>
          {label ?? box.label}
          {optional ? <span className="font-normal text-muted"> (optional)</span> : null}
        </>
      }
      hint={hint}
      error={error}
      className={className}
    >
      {control}
    </Field>
  );
}
