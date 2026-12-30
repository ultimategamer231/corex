"use client";

import { cn } from "@corex/ui/lib/utils";
import { words } from "@/words";
import type { View } from "@/lib/view";

/** Owner or Accountant: the same books in two languages. */
export function ViewSwitch({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return (
    <div
      role="group"
      aria-label={words.menu.view}
      className="bg-menu-switch relative grid grid-cols-2 rounded-[10px] p-[3px]"
    >
      {/* The white key slides to the other side. */}
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-y-[3px] left-[3px] w-[calc(50%-3px)] rounded-lg bg-background shadow-[0_1px_3px_rgb(25_27_56/0.22)] transition-transform duration-200 ease-out",
          view === "accountant" && "translate-x-full",
        )}
      />
      {(["owner", "accountant"] as const).map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={view === name}
          onClick={() => onChange(name)}
          className={cn(
            "relative min-h-11 rounded-lg text-sm font-semibold transition-colors duration-150",
            view === name ? "text-primary" : "text-ink-soft hover:text-ink",
          )}
        >
          {words.menu[name]}
        </button>
      ))}
    </div>
  );
}
