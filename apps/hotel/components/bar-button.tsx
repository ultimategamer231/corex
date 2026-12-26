"use client";

import { formatPhone } from "@corex/core/phone";
import { buttonVariants } from "@corex/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@corex/ui/components/popover";
import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";
import { BAR_ICON, BAR_LOOK } from "@/components/bar-look";
import { BAR_LABEL, type Bar, shortName } from "@/lib/calendar";
import { nightsBetween, stayWords } from "@/lib/days";

/** One stay in the calendar; pressing it says who, when and where to go. */
export function BarButton({
  bar,
  room,
  left,
  width,
  cells,
  cutLeft,
  cutRight,
}: {
  bar: Bar;
  room: string;
  /** Percent of the lane. */
  left: number;
  width: number;
  /** How many days wide, to know what fits. */
  cells: number;
  cutLeft: boolean;
  cutRight: boolean;
}) {
  const nights = nightsBetween(bar.from, bar.until);
  const title = bar.name || BAR_LABEL[bar.state];
  const when = bar.dayUse
    ? stayWords(bar.from, bar.from, true)
    : cutLeft || cutRight
      ? null
      : stayWords(bar.from, bar.until);
  return (
    <Popover>
      <PopoverTrigger
        className="absolute inset-y-0 flex cursor-pointer items-center"
        style={{ left: `calc(${left}% + 2px)`, width: `calc(${width}% - 4px)` }}
      >
        <span className="sr-only">
          {[title, `room ${room}`, when, BAR_LABEL[bar.state]].filter(Boolean).join(", ")}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "flex h-9 w-full items-center gap-1.5 overflow-hidden rounded-md text-[13px] font-semibold whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0",
            BAR_LOOK[bar.state],
            cells <= 1 ? "justify-center px-1" : "px-2",
            cutLeft && "rounded-l-none border-l-0",
            cutRight && "rounded-r-none border-r-0",
          )}
        >
          {cells > 2.4 ? BAR_ICON[bar.state] : null}
          <span className="truncate">{bar.name ? shortName(bar.name, cells) : title}</span>
          {cells >= 3 && bar.name && !cutLeft && !cutRight ? (
            <span className="ml-auto pl-2 font-medium">{nights} nights</span>
          ) : null}
        </span>
      </PopoverTrigger>
      <PopoverContent aria-label={title} align="start">
        <div className="flex flex-col gap-3">
          <div>
            <p className="text-base font-bold">{title}</p>
            <p className="text-[15px] text-ink-soft">
              Room {room}
              {when ? `, ${when}` : ""}
            </p>
          </div>
          <p
            className={cn(
              "inline-flex h-8 items-center gap-1.5 self-start rounded-md px-2.5 text-sm font-semibold [&_svg]:size-4",
              BAR_LOOK[bar.state],
            )}
          >
            <span aria-hidden="true">{BAR_ICON[bar.state]}</span>
            {BAR_LABEL[bar.state]}
          </p>
          {bar.phone ? <p className="text-[15px]">{formatPhone(bar.phone)}</p> : null}
          {bar.bookingId ? (
            <Link
              href={`/bookings/${bar.bookingId}`}
              className={buttonVariants({ variant: "primary", size: "sm" })}
            >
              Open booking {bar.number}
            </Link>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
