"use client";

import { FieldError } from "@/components/money/fields";

/** The Owner says yes to what happens with the rest before a grant is finished. */
export function RestFields({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          name="rest"
          value={value}
          required
          className="size-5 shrink-0 accent-primary"
        />
        <span>{label}</span>
      </label>
      <FieldError name="rest" />
    </div>
  );
}
