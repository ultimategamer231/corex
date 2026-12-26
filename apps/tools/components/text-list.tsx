"use client";

import { Pencil, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Fold } from "./fold";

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
    <Fold title={title} about={about}>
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
    </Fold>
  );
}
