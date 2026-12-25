"use client";

import { Button } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { Check } from "lucide-react";
import { useState } from "react";
import type { Page } from "@/lib/draw/page";
import { PageCanvas } from "./page-preview";

/** The person's own work in every look, side by side. */
export function LookPicker<Value extends string>({
  label,
  options,
  value,
  onChange,
  first = options.length,
  more = "looks",
  shape = "210 / 297",
}: {
  label: string;
  options: readonly { value: Value; name: string; page: Page | undefined }[];
  value: Value;
  onChange: (value: Value) => void;
  /** How many are shown at first; the others come with a button. */
  first?: number;
  /** The word in "Show 6 more looks". */
  more?: string;
  /** Width and height of a picture that is still being drawn. */
  shape?: string;
}) {
  // The chosen one is always in sight.
  const [all, setAll] = useState(() => options.findIndex((o) => o.value === value) >= first);
  const shown = all ? options : options.slice(0, first);
  return (
    <>
      <ul
        aria-label={label}
        className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 lg:gap-5"
      >
        {shown.map((option) => {
          const on = option.value === value;
          return (
            <li key={option.value}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onChange(option.value)}
                className={cn(
                  "block w-full cursor-pointer rounded-2xl border-2 p-2 transition-[border-color,background-color,transform] duration-150 active:scale-[0.98]",
                  on ? "border-primary-dark bg-tint" : "border-border hover:border-primary",
                )}
              >
                <span className="block overflow-hidden rounded border border-border bg-white">
                  {option.page ? (
                    <PageCanvas page={option.page} />
                  ) : (
                    <span className="block" style={{ aspectRatio: shape }} />
                  )}
                </span>
                <span className="flex min-h-11 items-center justify-center gap-1.5 text-[15px] leading-tight font-semibold">
                  {on ? <Check className="size-4.5 text-primary" aria-hidden="true" /> : null}
                  {option.name}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {all || options.length <= first ? null : (
        <Button variant="outline" className="mt-4 w-full" onClick={() => setAll(true)}>
          Show {options.length - first} more {more}
        </Button>
      )}
    </>
  );
}
