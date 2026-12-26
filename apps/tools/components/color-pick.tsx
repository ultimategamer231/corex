"use client";

import { cn } from "@corex/ui/lib/utils";
import { Check } from "lucide-react";
import { type ReactNode, useId } from "react";
import { inkOn } from "@/lib/draw/color";

/** Ready colors, and any color of one's own. */
export function ColorPick({
  label,
  colors,
  value,
  onChange,
  hint,
}: {
  label: string;
  colors: readonly { name: string; color: string }[];
  value: string;
  onChange: (color: string) => void;
  hint?: ReactNode;
}) {
  const id = useId();
  const own = !colors.some((ready) => ready.color === value);
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="mb-2 text-[15px] font-semibold">
        {label}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        {colors.map(({ name, color }) => (
          <button
            key={color}
            type="button"
            aria-label={name}
            title={name}
            aria-pressed={color === value}
            onClick={() => onChange(color)}
            className={cn(
              "flex size-11 cursor-pointer items-center justify-center rounded-full border-2 transition-[border-color,transform] duration-150 active:scale-95",
              color === value ? "border-ink" : "border-transparent hover:border-border-strong",
            )}
          >
            <span
              className="flex size-8 items-center justify-center rounded-full ring-1 ring-ink/15"
              style={{ background: color }}
            >
              {color === value ? (
                <Check
                  className="size-4"
                  strokeWidth={3}
                  style={{ color: inkOn(color) }}
                  aria-hidden="true"
                />
              ) : null}
            </span>
          </button>
        ))}
        <label
          className={cn(
            "relative flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 pr-4 pl-1.5 text-[15px] font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary",
            own ? "border-ink" : "border-border hover:border-border-strong",
          )}
        >
          <span
            aria-hidden="true"
            className="size-7 rounded-full ring-1 ring-ink/15"
            style={{
              background: own ? value : "conic-gradient(#d33, #d93, #3a5, #38c, #63b, #c38, #d33)",
            }}
          />
          Own color
          <input
            type="color"
            value={value}
            onChange={(event) => onChange(event.target.value.toLowerCase())}
            className="absolute -inset-0.5 size-[calc(100%+4px)] cursor-pointer opacity-0"
          />
        </label>
      </div>
      {hint ? <p className="mt-1.5 text-sm text-muted">{hint}</p> : null}
    </div>
  );
}
