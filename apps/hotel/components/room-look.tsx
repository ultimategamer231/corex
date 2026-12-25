import { cn } from "@corex/ui/lib/utils";
import { BedDouble, CircleCheck, Hammer, Hourglass, LogOut, SprayCan } from "lucide-react";
import type * as React from "react";
import type { RoomLook } from "@/lib/board";

const STRIPES =
  "text-ink-soft [background:repeating-linear-gradient(135deg,var(--color-surface-muted)_0_6px,var(--color-background)_6px_12px)]";

export const ROOM_BAND: Record<RoomLook, string> = {
  in: "bg-primary text-white",
  leave: "bg-info text-white",
  ready: "bg-tint text-primary-dark",
  dirty: "bg-warning-subtle text-warning",
  cleaning: "bg-warning-subtle text-warning",
  repair: STRIPES,
};

export const ROOM_ICON: Record<RoomLook, React.ReactElement> = {
  in: <BedDouble />,
  leave: <LogOut />,
  ready: <CircleCheck />,
  dirty: <SprayCan />,
  cleaning: <Hourglass />,
  repair: <Hammer />,
};

/** The small coloured square with the icon of a room's state. */
export function RoomMark({ look, className }: { look: RoomLook; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-6 shrink-0 items-center justify-center rounded-md [&_svg]:size-3.5",
        ROOM_BAND[look],
        className,
      )}
    >
      {ROOM_ICON[look]}
    </span>
  );
}
