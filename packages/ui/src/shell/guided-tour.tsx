"use client";

import { Map as MapIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog as DialogPrimitive } from "radix-ui";
import type * as React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { CorexMark } from "../brand";
import { Button } from "../components/button";
import { Dialog, DialogClose, DialogContent } from "../components/dialog";
import { cn } from "../lib/utils";
import { type Box, tourPlace, type TourPlace } from "./tour-position";

export type GuidedTourStop = {
  /** In the list on the welcome message. */
  name: string;
  title: string;
  text: string;
  /** The page this stop opens, whose menu entry it points at. */
  href?: string;
  /** CSS selector of something else to point at. */
  target?: string;
};

/** "welcome", the number of the stop being shown, or null when closed. */
export type TourState = "welcome" | number | null;

type Props = {
  state: TourState;
  onChange: (state: TourState) => void;
  stops: GuidedTourStop[];
  welcomeTitle: string;
  welcomeLead: string;
};

/** A short, skippable tour: a welcome message, then a card that points at each menu entry. */
export function GuidedTour({ state, onChange, stops, welcomeTitle, welcomeLead }: Props) {
  const router = useRouter();
  const show = (index: number) => {
    const stop = stops[index];
    if (!stop) return onChange(null);
    if (stop.href) router.push(stop.href);
    onChange(index);
  };
  const stop = typeof state === "number" ? stops[state] : undefined;
  return (
    <>
      <Dialog open={state === "welcome"} onOpenChange={(open) => (open ? null : onChange(null))}>
        <DialogContent
          showCloseButton={false}
          className="max-h-[calc(100dvh-2rem)] max-w-xl gap-0 overflow-y-auto p-0"
        >
          <div className="dark-surface flex items-center gap-4 bg-primary-dark p-6 text-white sm:p-7">
            <CorexMark className="size-12 shrink-0" />
            <div>
              <DialogPrimitive.Title className="font-display text-[clamp(20px,4vw,26px)] leading-tight font-bold text-white">
                {welcomeTitle}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-1 text-[15px] text-on-dark">
                {welcomeLead}
              </DialogPrimitive.Description>
            </div>
          </div>
          <div className="flex flex-col gap-6 p-6 sm:p-7">
            <ol className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {stops.map((s, i) => (
                <li key={s.name} className="flex items-center gap-3 text-[15px]">
                  <span
                    aria-hidden="true"
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-tint text-sm font-bold text-primary-dark"
                  >
                    {i + 1}
                  </span>
                  {s.name}
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-3">
              <Button variant="accent" onClick={() => show(0)}>
                <MapIcon aria-hidden="true" />
                Start the tour
              </Button>
              <DialogClose asChild>
                <Button variant="ghost">Explore on my own</Button>
              </DialogClose>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <DialogPrimitive.Root
        open={stop !== undefined}
        onOpenChange={(open) => (open ? null : onChange(null))}
      >
        {stop && typeof state === "number" ? (
          <StopCard stop={stop} index={state} count={stops.length} show={show} />
        ) : null}
      </DialogPrimitive.Root>
    </>
  );
}

/** The visible element a stop points at; on phones a page under "More" points at that button. */
function findTarget(stop: GuidedTourStop): Element | null {
  const selectors = stop.target
    ? [stop.target]
    : [`nav[aria-label="Main"] a[href="${stop.href ?? ""}"]`, "[data-tour-more]"];
  for (const selector of selectors) {
    for (const element of document.querySelectorAll(selector)) {
      if (element.getClientRects().length > 0) return element;
    }
  }
  return null;
}

type Layout = { box: Box | null; place: TourPlace };

function StopCard({
  stop,
  index,
  count,
  show,
}: {
  stop: GuidedTourStop;
  index: number;
  count: number;
  show: (index: number) => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [layout, setLayout] = useState<Layout | null>(null);

  const measure = useCallback(() => {
    const element = card.current;
    if (!element) return;
    const target = findTarget(stop)?.getBoundingClientRect();
    const box = target
      ? {
          left: target.left - 4,
          top: target.top - 2,
          width: target.width + 8,
          height: target.height + 4,
        }
      : null;
    const size = { width: element.offsetWidth, height: element.offsetHeight };
    const view = { width: window.innerWidth, height: window.innerHeight };
    setLayout({ box, place: tourPlace(box, size, view) });
  }, [stop]);

  // Follows the menu entry when the window changes size or the page behind it loads.
  useEffect(() => {
    const target = findTarget(stop);
    target?.scrollIntoView({ block: "nearest" });
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    if (card.current) observer.observe(card.current);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true, capture: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, { capture: true });
    };
  }, [stop, measure]);

  const last = index === count - 1;
  const box = layout?.box;
  const arrow = layout?.place.arrow;
  return (
    <DialogPrimitive.Portal>
      {box ? (
        // The ring's huge shadow dims everything except the menu entry itself.
        <div
          aria-hidden="true"
          data-slot="tour-spotlight"
          className="pointer-events-none fixed z-50 rounded-xl ring-3 ring-accent transition-[left,top,width,height] duration-200 ease-out"
          style={{
            ...box,
            boxShadow: "0 0 0 3px var(--color-accent), 0 0 0 200vmax var(--tour-dim)",
          }}
        />
      ) : null}
      <DialogPrimitive.Overlay
        className={cn("fixed inset-0 z-50", box ? "bg-transparent" : "bg-ink/50")}
      />
      <DialogPrimitive.Content
        ref={card}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (next.current ?? card.current)?.focus();
        }}
        onInteractOutside={(event) => event.preventDefault()}
        className={cn(
          // Above the spotlight, whose shadow would otherwise dim the card too.
          "fixed z-60 flex max-h-[calc(100dvh-2rem)] w-[min(23rem,calc(100vw-2rem))] flex-col gap-3 rounded-2xl bg-background p-5 text-ink shadow-preview outline-none",
          "transition-[left,top,opacity] duration-200 ease-out",
          layout ? "opacity-100" : "opacity-0",
        )}
        style={{ left: layout?.place.left ?? 16, top: layout?.place.top ?? 16 }}
      >
        {arrow ? <Arrow {...arrow} /> : null}
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-muted">
            Stop {index + 1} of {count}
          </p>
          <DialogClose className="inline-flex min-h-11 items-center rounded-md px-1 text-sm font-semibold text-primary underline underline-offset-4 hover:no-underline">
            Skip the tour
          </DialogClose>
        </div>
        <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
          <div
            className="h-full origin-left rounded-full bg-accent transition-transform duration-200 ease-out"
            style={{ transform: `scaleX(${(index + 1) / count})` }}
          />
        </div>
        <div aria-live="polite" className="flex flex-col gap-1.5">
          <DialogPrimitive.Title className="font-display text-xl leading-snug font-bold">
            {stop.title}
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="text-[15px] leading-relaxed text-ink-soft">
            {stop.text}
          </DialogPrimitive.Description>
        </div>
        <div className="mt-1 flex justify-between gap-3">
          {index > 0 ? (
            <Button variant="outline" onClick={() => show(index - 1)}>
              Back
            </Button>
          ) : (
            <span />
          )}
          {last ? (
            <DialogClose asChild>
              <Button variant="accent">Finish</Button>
            </DialogClose>
          ) : (
            <Button variant="accent" ref={next} onClick={() => show(index + 1)}>
              Next stop
            </Button>
          )}
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

function Arrow({ side, offset }: NonNullable<TourPlace["arrow"]>) {
  const style: React.CSSProperties =
    side === "left" ? { left: -6, top: offset - 7 } : { left: offset - 7, [side]: -6 };
  return (
    <span aria-hidden="true" className="absolute size-3.5 rotate-45 bg-background" style={style} />
  );
}
