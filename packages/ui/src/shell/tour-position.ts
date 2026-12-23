/** Where a tour card goes: beside the menu entry on a computer, above or below it on a phone. */

export type Box = { left: number; top: number; width: number; height: number };

export type TourPlace = {
  left: number;
  top: number;
  /** Side of the card its arrow is on, and how far along that side; null without a target. */
  arrow: { side: "left" | "top" | "bottom"; offset: number } | null;
};

const EDGE = 16;
const GAP = 18;
const PHONE = 768;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, Math.max(min, max)));

export function tourPlace(
  target: Box | null,
  card: { width: number; height: number },
  view: { width: number; height: number },
): TourPlace {
  const maxLeft = view.width - card.width - EDGE;
  const maxTop = view.height - card.height - EDGE;
  if (!target) {
    return {
      left: clamp((view.width - card.width) / 2, EDGE, maxLeft),
      top: clamp((view.height - card.height) / 2, EDGE, maxTop),
      arrow: null,
    };
  }
  const middleX = target.left + target.width / 2;
  const middleY = target.top + target.height / 2;
  const roomRight = target.left + target.width + GAP <= maxLeft;
  if (view.width >= PHONE && roomRight && target.left < view.width / 3) {
    const top = clamp(middleY - card.height / 3, EDGE, maxTop);
    return {
      left: target.left + target.width + GAP,
      top,
      arrow: { side: "left", offset: clamp(middleY - top, 24, card.height - 24) },
    };
  }
  const left = clamp(middleX - card.width / 2, EDGE, maxLeft);
  const offset = clamp(middleX - left, 24, card.width - 24);
  return middleY < view.height / 2
    ? {
        left,
        top: clamp(target.top + target.height + GAP, EDGE, maxTop),
        arrow: { side: "top", offset },
      }
    : {
        left,
        top: clamp(target.top - GAP - card.height, EDGE, maxTop),
        arrow: { side: "bottom", offset },
      };
}
