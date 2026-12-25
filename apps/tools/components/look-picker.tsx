"use client";

import { cn } from "@corex/ui/lib/utils";
import { Check } from "lucide-react";
import type { Page } from "@/lib/draw/page";
import { PageCanvas } from "./page-preview";

/** The person's own work in every look, side by side. */
export function LookPicker<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: Value; name: string; page: Page | undefined }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <ul
      aria-label={label}
      className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 lg:gap-5"
    >
      {options.map((option) => {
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
                  <span className="block aspect-[210/297]" />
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
  );
}
