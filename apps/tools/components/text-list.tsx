"use client";

import { ChevronDown, Pencil, Plus } from "lucide-react";
import type { ReactNode } from "react";

/** All texts of a page as a list, for keyboards, screen readers and empty ones. */
export function TextList({
  title,
  about,
  texts,
  onOpen,
}: {
  title: string;
  about: ReactNode;
  texts: { box: string; label: string; value: string }[];
  onOpen: (box: string) => void;
}) {
  return (
    <details className="group border-y border-border">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-muted">{about}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-5 shrink-0 text-primary transition-transform duration-200 group-open:rotate-180"
        />
      </summary>
      <ul className="pb-2">
        {texts.map(({ box, label, value }) => (
          <li key={box}>
            <button
              type="button"
              onClick={() => onOpen(box)}
              className="flex min-h-14 w-full cursor-pointer items-center gap-3 border-t border-border-subtle py-2 text-left hover:bg-surface"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-muted">{label}</span>
                <span className="block truncate font-semibold">{value || "Add"}</span>
              </span>
              {value ? (
                <Pencil className="size-4.5 shrink-0 text-primary" aria-hidden="true" />
              ) : (
                <Plus className="size-4.5 shrink-0 text-primary" aria-hidden="true" />
              )}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
