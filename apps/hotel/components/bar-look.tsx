import { BedDouble, Check, Hammer, Hourglass, LogOut, Umbrella } from "lucide-react";
import type * as React from "react";
import type { BarState } from "@/lib/calendar";

/** Colour, line and icon together, so nobody needs the colour to read the calendar. */
export const BAR_LOOK: Record<BarState, string> = {
  in: "bg-primary text-white",
  booked: "border-[1.5px] border-primary bg-tint text-primary-dark",
  waiting: "border-[1.5px] border-dashed border-warning bg-warning-subtle text-warning",
  out: "border border-border-strong/40 bg-surface-muted text-ink-soft",
  repair:
    "border border-border-strong/60 text-ink-soft [background:repeating-linear-gradient(135deg,var(--color-surface-muted)_0_6px,var(--color-background)_6px_12px)]",
  kept: "border-[1.5px] border-dotted border-border-strong bg-background text-ink-soft",
  cancelled: "",
  no_show: "",
};

export const BAR_ICON: Record<BarState, React.ReactElement> = {
  in: <BedDouble />,
  booked: <Check />,
  waiting: <Hourglass />,
  out: <LogOut />,
  repair: <Hammer />,
  kept: <Umbrella />,
  cancelled: <LogOut />,
  no_show: <LogOut />,
};
