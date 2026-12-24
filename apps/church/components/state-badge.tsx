import { Badge } from "@corex/ui/components/badge";
import { Check, Clock, Plane, Sparkles } from "lucide-react";
import type { MemberState } from "@/lib/members";

/** A member's state as a word with a small picture, never by color alone. */
export function StateBadge({ state }: { state: MemberState }) {
  const Icon =
    state.tone === "brand"
      ? Check
      : state.tone === "info"
        ? Sparkles
        : state.tone === "warning"
          ? Clock
          : null;
  return (
    <Badge variant={state.tone}>
      {Icon ? (
        <Icon aria-hidden="true" className="size-3.5" />
      ) : state.label.startsWith("Excused") ? (
        <Plane aria-hidden="true" className="size-3.5" />
      ) : null}
      {state.label}
    </Badge>
  );
}
