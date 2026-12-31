"use client";

import { ChevronDown } from "lucide-react";
import type { Choice } from "@/components/money/options";

/** Several from a list. Closed it says what is chosen, so a budget with many lines stays short. */
export function Picker({
  label,
  empty,
  list,
  chosen,
  taken = [],
  onChange,
}: {
  label: string;
  /** What it says when nothing is chosen. */
  empty: string;
  list: readonly Choice[];
  chosen: readonly string[];
  /** Chosen somewhere else already. */
  taken?: readonly string[];
  onChange: (ids: string[]) => void;
}) {
  const free = list.filter((c) => chosen.includes(c.id) || !taken.includes(c.id));
  const names = list.filter((c) => chosen.includes(c.id)).map((c) => c.name);
  return (
    <details className="group rounded-lg border border-border-strong bg-background">
      <summary
        aria-label={`${label}: ${names.join(", ") || empty}`}
        className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 py-2 [&::-webkit-details-marker]:hidden"
      >
        <span className={names.length > 0 ? "min-w-0 break-words" : "text-muted"}>
          {names.join(", ") || empty}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-muted transition-transform duration-150 group-open:rotate-180"
        />
      </summary>
      <ul className="max-h-64 overflow-y-auto border-t border-border px-1 py-1">
        {free.map((c) => (
          <li key={c.id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-surface">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-primary"
                checked={chosen.includes(c.id)}
                onChange={(e) =>
                  onChange(
                    e.target.checked ? [...chosen, c.id] : chosen.filter((id) => id !== c.id),
                  )
                }
              />
              <span className="min-w-0 break-words">{c.name}</span>
            </label>
          </li>
        ))}
      </ul>
    </details>
  );
}
