"use client";

import { useOptionalOffline } from "@corex/core/offline/react";
import { cn } from "@corex/ui/lib/utils";
import { CircleAlert, Wifi, WifiOff } from "lucide-react";
import Link from "next/link";
import { useDesk } from "@/components/books/desk";
import { useOnline } from "@/components/books/online";
import { Spinner } from "@/components/spinner";
import { words } from "@/words";

const LOOK =
  "inline-flex min-h-8 items-center gap-2 rounded-[7px] px-2.5 text-[13px] font-semibold whitespace-nowrap md:min-h-11 md:text-sm";

/** The connection, and what waits on this device. Changes are read out. */
export function Status() {
  const connected = useOnline();
  const desk = useDesk();
  const waiting = (useOptionalOffline()?.items.length ?? 0) + (desk?.count.work ?? 0);
  // On the pages without internet only an answer of the server counts.
  const online = connected && !(desk?.inside && desk.link !== "ok");
  // Nothing goes out of a device that the owner closed.
  const closed = desk?.file?.state === "closed" && waiting > 0;
  const late = closed || (desk?.quiet !== undefined && desk.quiet !== "fine");
  const W = words.status;
  const long = !online
    ? waiting > 0
      ? W.waiting(waiting)
      : W.offline
    : closed
      ? W.waitingShort(waiting)
      : waiting > 0
        ? W.sending(waiting)
        : W.allSent;
  const short =
    !online && waiting > 0 ? W.waitingShort(waiting) : online && !waiting ? W.online : long;
  const look = cn(
    LOOK,
    online && !late
      ? "border border-border bg-background text-ink md:border-0 md:bg-transparent"
      : "border-wait-edge border bg-warning-subtle text-warning",
  );
  const inside = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          "grid place-items-center",
          online && !late && "md:size-[26px] md:rounded-full md:bg-tint",
        )}
      >
        {!online ? (
          <WifiOff className="size-4" />
        ) : late ? (
          <CircleAlert className="size-4" />
        ) : waiting > 0 ? (
          <Spinner className="size-4 text-primary" />
        ) : (
          <Wifi className="size-4 text-primary" />
        )}
      </span>
      <span className="md:hidden">{short}</span>
      <span className="hidden md:inline">{long}</span>
    </>
  );
  const state = online ? "online" : "offline";
  return (
    <div role="status" aria-live="polite" className="shrink-0">
      {desk?.file ? (
        <Link href="/device" data-state={state} className={cn(look, "min-h-11")}>
          {inside}
          <span className="sr-only">{`, ${W.device}`}</span>
        </Link>
      ) : (
        <span data-state={state} className={look}>
          {inside}
        </span>
      )}
    </div>
  );
}
