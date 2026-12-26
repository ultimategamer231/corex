"use client";

import { cn } from "@corex/ui/lib/utils";
import { type ReactNode, useId } from "react";

/** One of a few, side by side, as on the Business Hub. */
export function Choice<Value extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly { value: Value; name: string; icon?: ReactNode }[];
  value: Value;
  onChange: (value: Value) => void;
  /** The columns, for example "grid-cols-2". */
  className?: string;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="mb-2 text-[15px] font-semibold">
        {label}
      </p>
      <div className={cn("grid grid-cols-2 gap-2", className)}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex min-h-12 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl border-[1.5px] px-2 text-[15px] leading-tight font-semibold transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-[18px] [&_svg]:shrink-0",
              option.value === value
                ? "border-primary-dark bg-primary-dark text-white"
                : "border-border-strong bg-background text-ink hover:border-primary",
            )}
          >
            {option.icon}
            {option.name}
          </button>
        ))}
      </div>
    </div>
  );
}
