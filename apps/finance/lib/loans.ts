// Loans of the business (FIN-56): how they are read, and the words for their state.
import type { ComponentProps } from "react";
import type { State } from "@/components/state";
import { words } from "@/words";
import { daysAfter } from "./form-starts";

const W = words.loans;
type Look = ComponentProps<typeof State>["look"];

export function loanState(
  l: { state: string | null; next_on: string | null },
  today: string,
): { look: Look; label: string } {
  if (l.state !== "running")
    return {
      look: l.state === "done" ? "done" : "quiet",
      label: W.states[l.state as "done" | "waived" | "void"],
    };
  if (l.next_on && l.next_on < today) return { look: "wrong", label: W.states.late };
  if (l.next_on && l.next_on <= daysAfter(today, 7)) return { look: "waits", label: W.states.soon };
  return { look: "quiet", label: W.states.running };
}
