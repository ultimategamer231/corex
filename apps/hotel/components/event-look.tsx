import { Badge } from "@corex/ui/components/badge";
import { money } from "@corex/product/format";
import { type EventState, eventBadge } from "@/lib/events";

/** Colour and line together, as in the calendar of the rooms. */
export const EVENT_LOOK: Record<Exclude<EventState, "cancelled"> | "setup", string> = {
  booked: "border-[1.5px] border-primary bg-tint text-primary-dark",
  waiting: "border-[1.5px] border-dashed border-warning bg-warning-subtle text-warning",
  now: "border-[1.5px] border-primary bg-primary text-white",
  over: "border border-border-strong/40 bg-surface-muted text-ink-soft",
  setup:
    "border border-border-strong/60 text-ink-soft [background:repeating-linear-gradient(135deg,var(--color-surface-muted)_0_6px,var(--color-background)_6px_12px)]",
};

export function EventBadge({
  event,
  today,
}: {
  event: Parameters<typeof eventBadge>[0] & { currency: string | null };
  today: string;
}) {
  const { text, variant } = eventBadge(event, today, (m) => money(m, event.currency ?? "USD"));
  return <Badge variant={variant}>{text}</Badge>;
}
