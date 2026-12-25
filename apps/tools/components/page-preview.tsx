"use client";

import { cn } from "@corex/ui/lib/utils";
import { type MouseEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { drawPage } from "@/lib/draw/canvas";
import type { Page, Spot } from "@/lib/draw/page";

/** How far from a word a finger may land, in points of the screen. */
const REACH = 24;

function spotAt(page: Page, x: number, y: number, reach: number): Spot | null {
  let best: Spot | null = null;
  let nearest = reach;
  for (const spot of page.spots) {
    const away = Math.hypot(
      Math.max(spot.x - x, 0, x - spot.x - spot.w),
      Math.max(spot.y - y, 0, y - spot.y - spot.h),
    );
    if (away < nearest || (away === 0 && nearest === 0)) {
      nearest = away;
      best = spot;
    }
  }
  return best;
}

/** One page as it will be downloaded. With `onTap` its words can be tapped to change them. */
export function PagePreview({
  page,
  label,
  onTap,
  active,
  className,
}: {
  page: Page;
  label: string;
  /** Gets the name of the box a word comes from; the first one of the page by keyboard. */
  onTap?: (from: string) => void;
  /** The box that is open now. */
  active?: string | null;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [over, setOver] = useState<string | null>(null);

  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    const show = () => {
      const width = target.clientWidth;
      if (width === 0) return;
      // Sharp on good screens, without the memory of three times the size.
      const pixels = Math.round(width * Math.min(2.5, Math.max(1, window.devicePixelRatio)));
      const scale = pixels / page.w;
      const height = Math.round(page.h * scale);
      if (target.width !== pixels) target.width = pixels;
      if (target.height !== height) target.height = height;
      const pen = target.getContext("2d");
      if (pen) drawPage(pen, page, scale);
    };
    show();
    let width = target.clientWidth;
    const watch = new ResizeObserver(() => {
      if (target.clientWidth === width) return;
      width = target.clientWidth;
      show();
    });
    watch.observe(target);
    return () => watch.disconnect();
  }, [page]);

  const drawing = (
    <canvas
      ref={canvas}
      aria-hidden="true"
      className="block w-full bg-white"
      style={{ aspectRatio: `${page.w} / ${page.h}` }}
    />
  );
  if (!onTap)
    return (
      <div role="img" aria-label={label} className={cn("overflow-hidden", className)}>
        {drawing}
      </div>
    );

  const find = (event: MouseEvent<HTMLElement> | PointerEvent<HTMLElement>, reach: number) => {
    const place = event.currentTarget.getBoundingClientRect();
    const scale = page.w / place.width;
    return spotAt(
      page,
      (event.clientX - place.left) * scale,
      (event.clientY - place.top) * scale,
      reach * scale,
    );
  };
  const shown = active ?? over;
  const marked = shown === null ? [] : page.spots.filter((spot) => spot.from === shown);
  const ring = marked.length
    ? {
        left: Math.min(...marked.map((s) => s.x)),
        top: Math.min(...marked.map((s) => s.y)),
        right: Math.max(...marked.map((s) => s.x + s.w)),
        bottom: Math.max(...marked.map((s) => s.y + s.h)),
      }
    : null;
  return (
    <button
      type="button"
      aria-label={`${label}. Tap a text to change it.`}
      className={cn("relative block w-full cursor-pointer text-left", className)}
      onClick={(event) => {
        // By keyboard there is no place: start with the first words that can be changed.
        const spot =
          event.detail === 0
            ? page.spots.find((s) => !s.from.startsWith("fixed:"))
            : find(event, REACH);
        if (spot) onTap(spot.from);
      }}
      onPointerMove={(event) => {
        if (event.pointerType === "mouse") setOver(find(event, 4)?.from ?? null);
      }}
      onPointerLeave={() => setOver(null)}
    >
      {drawing}
      {ring && !shown?.startsWith("fixed:") ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute rounded-md outline-2 outline-offset-2 outline-accent"
          style={{
            left: `${(ring.left / page.w) * 100}%`,
            top: `${(ring.top / page.h) * 100}%`,
            width: `${((ring.right - ring.left) / page.w) * 100}%`,
            height: `${((ring.bottom - ring.top) / page.h) * 100}%`,
          }}
        />
      ) : null}
    </button>
  );
}
