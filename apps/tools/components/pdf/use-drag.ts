"use client";

import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";

/** A finger rests this long before a card comes along; a shorter touch scrolls the page. */
const HOLD = 260;
const NEAR = 8;
/** Close to the edge of the screen the page scrolls by itself. */
const EDGE = 90;

export type Drag = { id: string; width: number };

/**
 * Moving a card with a mouse or a finger. The list changes while the card moves over it;
 * letting go keeps it, Escape puts it back. The arrows do the same without dragging.
 */
export function useDrag({
  over,
  drop,
  cancel,
}: {
  /** The card `id` is now above the card `other`. */
  over: (id: string, other: string) => void;
  drop: (id: string) => void;
  cancel: () => void;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  /** The picture under the finger. It is moved by hand, so 200 cards are not drawn again. */
  const ghost = useRef<HTMLDivElement>(null);
  const latest = useRef({ over, drop, cancel });
  useEffect(() => {
    latest.current = { over, drop, cancel };
  });
  const stopNow = useRef<() => void>(undefined);
  useEffect(() => () => stopNow.current?.(), []);
  /** The click that follows a drag does not choose the card. */
  const moved = useRef(false);

  const wasDrag = useCallback(() => moved.current, []);

  const begin = useCallback((event: PointerEvent<HTMLElement>, id: string) => {
    if (event.button !== 0 || !event.isPrimary) return;
    stopNow.current?.();
    moved.current = false;
    const { pointerId, pointerType, clientX, clientY, currentTarget } = event;
    const { width } = currentTarget.getBoundingClientRect();
    let [x, y] = [clientX, clientY];
    let live = false;
    let frame = 0;

    const follow = () => {
      const card = ghost.current;
      if (!card) return;
      card.style.transform = `translate(${x - width / 2}px, ${y - width / 2}px) scale(1.03)`;
      card.style.visibility = "visible";
    };
    const lift = () => {
      live = true;
      moved.current = true;
      setDrag({ id, width });
      if (pointerType !== "mouse") navigator.vibrate?.(12);
      scroll();
    };
    const timer = pointerType === "mouse" ? undefined : setTimeout(lift, HOLD);
    const find = () => {
      const other = document
        .elementsFromPoint(x, y)
        .map((element) => element.closest<HTMLElement>("[data-card]")?.dataset.card)
        .find(Boolean);
      if (other && other !== id) latest.current.over(id, other);
    };
    const scroll = () => {
      follow();
      const up = Math.min(0, y - EDGE);
      const down = Math.max(0, y - (window.innerHeight - EDGE));
      if (up || down) {
        window.scrollBy({ top: (up + down) / 5, behavior: "instant" });
        find();
      }
      frame = requestAnimationFrame(scroll);
    };
    const move = (next: globalThis.PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      [x, y] = [next.clientX, next.clientY];
      if (live) {
        follow();
        find();
      } else if (Math.hypot(x - clientX, y - clientY) > NEAR) {
        if (pointerType === "mouse") lift();
        else stop();
      }
    };
    const end = (next: globalThis.PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      const was = live;
      stop();
      // Only the click of this same movement is ignored, not a later one from the keyboard.
      setTimeout(() => (moved.current = false), 300);
      if (was) (next.type === "pointerup" ? latest.current.drop : latest.current.cancel)(id);
    };
    const key = (next: KeyboardEvent) => {
      if (next.key !== "Escape" || !live) return;
      stop();
      latest.current.cancel();
    };
    // Without this the phone would scroll instead of moving the card.
    const hold = (next: TouchEvent) => {
      if (live) next.preventDefault();
    };
    const stop = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      live = false;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keydown", key);
      window.removeEventListener("touchmove", hold);
      stopNow.current = undefined;
      setDrag(null);
    };
    stopNow.current = stop;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("keydown", key);
    window.addEventListener("touchmove", hold, { passive: false });
  }, []);

  return { drag, ghost, begin, wasDrag };
}
