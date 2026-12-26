"use client";

import { cn } from "@corex/ui/lib/utils";
import { useEffect, useRef, useState } from "react";
import type { GetThumb } from "@/lib/pdf/use-thumbs";

/** Width and height of the gray field, and the free room around the page in it. */
const FIELD = { w: 90, h: 102 };
const ROOM = { w: 72, h: 84 };

export type Shown = {
  /** The page as it is seen without a turn by the person. Any unit. */
  w: number;
  h: number;
  /** Turned by the person, clockwise. */
  turn: number;
};

/** One page in its gray field, as large as it fits, also when it is turned. */
export function Sheet({
  page: { w, h, turn },
  picture,
  className,
}: {
  page: Shown;
  picture: string | null;
  className?: string;
}) {
  const [across, down] = turn % 180 === 0 ? [w, h] : [h, w];
  const scale = Math.min(ROOM.w / across, ROOM.h / down);
  return (
    <span
      className={cn("relative block w-full overflow-hidden bg-surface-muted", className)}
      style={{ aspectRatio: `${FIELD.w} / ${FIELD.h}` }}
    >
      <span
        className="absolute top-1/2 left-1/2 block bg-white shadow-[0_4px_12px_-3px_rgb(6_70_68/0.35)]"
        style={{
          width: `${((w * scale) / FIELD.w) * 100}%`,
          height: `${((h * scale) / FIELD.h) * 100}%`,
          transform: `translate(-50%, -50%) rotate(${turn}deg)`,
        }}
      >
        {picture ? (
          // eslint-disable-next-line @next/next/no-img-element -- made on this device
          <img src={picture} alt="" draggable={false} className="block size-full" />
        ) : null}
      </span>
    </span>
  );
}

/** The picture of a page, asked for once the page comes near the screen. */
export function useThumb(get: GetThumb, file: File | undefined, page: number) {
  const place = useRef<HTMLElement>(null);
  const [picture, setPicture] = useState<string | null>(null);
  useEffect(() => {
    const target = place.current;
    if (!target || !file) return;
    let gone = false;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        watch.disconnect();
        get(file, page).then(
          (address) => {
            if (!gone) setPicture(address);
          },
          () => {
            // The part that draws pages did not load, for example. Soon once more.
            tries += 1;
            if (!gone && tries <= 5) timer = setTimeout(() => watch.observe(target), tries * 2000);
          },
        );
      },
      { rootMargin: "300px" },
    );
    watch.observe(target);
    return () => {
      gone = true;
      clearTimeout(timer);
      watch.disconnect();
    };
  }, [get, file, page]);
  return { place, picture };
}
