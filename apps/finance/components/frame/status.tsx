"use client";

import { useOffline } from "@corex/core/offline/react";
import { cn } from "@corex/ui/lib/utils";
import { Wifi, WifiOff } from "lucide-react";
import { Spinner } from "@/components/spinner";
import { words } from "@/words";

/** The connection, and what waits on this device. Changes are read out. */
export function Status() {
  const { online, items } = useOffline();
  const waiting = items.length;
  const W = words.status;
  const long = !online
    ? waiting > 0
      ? W.waiting(waiting)
      : W.offline
    : waiting > 0
      ? W.sending(waiting)
      : W.allSent;
  const short =
    !online && waiting > 0 ? W.waitingShort(waiting) : online && !waiting ? W.online : long;
  return (
    <div role="status" aria-live="polite" className="shrink-0">
      <span
        data-state={online ? "online" : "offline"}
        className={cn(
          "inline-flex min-h-8 items-center gap-2 rounded-[7px] px-2.5 text-[13px] font-semibold whitespace-nowrap md:min-h-11 md:text-sm",
          online
            ? "border border-border bg-background text-ink md:border-0 md:bg-transparent"
            : "border-wait-edge border bg-warning-subtle text-warning",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "grid place-items-center",
            online && "md:size-[26px] md:rounded-full md:bg-tint",
          )}
        >
          {!online ? (
            <WifiOff className="size-4" />
          ) : waiting > 0 ? (
            <Spinner className="size-4 text-primary" />
          ) : (
            <Wifi className="size-4 text-primary" />
          )}
        </span>
        <span className="md:hidden">{short}</span>
        <span className="hidden md:inline">{long}</span>
      </span>
    </div>
  );
}
