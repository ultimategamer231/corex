"use client";

import { cn } from "@corex/ui/lib/utils";
import {
  BedDouble,
  Car,
  Coffee,
  Gift as GiftIcon,
  Scissors,
  ShoppingBag,
  Utensils,
} from "lucide-react";
import type * as React from "react";
import { useEffect, useState } from "react";
import type { BusinessKind } from "@/lib/business";
import { giftMark, type Step } from "@/lib/card";

export const BUSINESS_ICON: Record<BusinessKind, React.ReactElement> = {
  restaurant: <Utensils />,
  cafe: <Coffee />,
  salon: <Scissors />,
  shop: <ShoppingBag />,
  hotel: <BedDouble />,
  garage: <Car />,
};

/** Stamps this phone has already shown, so a new one is celebrated once. */
const SEEN = "corex-stamps-seen";

function useFresh(card: string | undefined, stamps: number): number {
  const [fresh, setFresh] = useState(0);
  useEffect(() => {
    if (!card) return;
    const now = `${card}:${stamps}`;
    let before: string | null = null;
    try {
      before = window.localStorage.getItem(SEEN);
      window.localStorage.setItem(SEEN, now);
    } catch {
      return;
    }
    if (!before || before === now) return;
    const [seenCard, seen] = before.split(":");
    if (seenCard !== card || Number(seen) >= stamps) return;
    // After the first paint, so the stamp is seen landing on the card.
    const timer = setTimeout(() => setFresh(stamps), 150);
    return () => clearTimeout(timer);
  }, [card, stamps]);
  return fresh;
}

/**
 * The stamp card: one place per visit, filled as the guest comes back, with the rewards on
 * their own places. Read out as one sentence.
 */
export function StampCard({
  title,
  detail,
  stamps,
  size,
  steps,
  business,
  cardKey,
  className,
}: {
  title: string;
  detail?: string;
  stamps: number;
  size: number;
  steps: Step[];
  business: BusinessKind;
  /** Whose card, on the guest's own page: a stamp added since the last look lands with a mark. */
  cardKey?: string;
  className?: string;
}) {
  const fresh = useFresh(cardKey, stamps);
  const gifts = new Map(steps.map((s) => [s.visit_no, s]));
  return (
    <section
      aria-label="Stamp card"
      className={cn(
        "dark-surface @container flex flex-col gap-4 rounded-3xl bg-primary-dark p-5 text-white",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="font-display text-xl leading-tight font-extrabold">{title}</h2>
          {detail ? <p className="text-sm text-on-dark">{detail}</p> : null}
        </div>
        <p className="shrink-0 font-display text-xl leading-tight font-extrabold">
          <span className="sr-only">Stamps: </span>
          {stamps}
          <span className="font-bold text-on-dark-muted"> / {size}</span>
        </p>
      </div>
      <div aria-hidden="true" className="grid grid-cols-5 justify-items-center gap-2.5">
        {Array.from({ length: size }, (_, i) => {
          const no = i + 1;
          const gift = gifts.get(no);
          const done = no <= stamps;
          return (
            <span
              key={no}
              className={cn(
                "inline-flex aspect-square w-full max-w-14 items-center justify-center rounded-full font-display text-[clamp(12px,4.6cqi,16px)] font-extrabold [&_svg]:size-[44%]",
                done
                  ? gift
                    ? "bg-accent text-accent-foreground"
                    : "bg-white text-primary"
                  : gift
                    ? "border-[2.5px] border-accent-on-dark bg-primary-darker text-white"
                    : "border-2 border-dashed border-on-dark-muted font-semibold text-on-dark",
                fresh === no &&
                  "animate-in ring-4 ring-accent duration-500 ease-out-soft fade-in zoom-in-150 motion-reduce:animate-none",
              )}
            >
              {done ? (
                gift ? (
                  <GiftIcon />
                ) : (
                  BUSINESS_ICON[business]
                )
              ) : gift ? (
                (giftMark(gift) ?? <GiftIcon />)
              ) : (
                no
              )}
            </span>
          );
        })}
      </div>
    </section>
  );
}
