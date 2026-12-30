// Colors a client chose stay readable: what is written on them, and what is written in them.

const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
function light(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const v = channel(hex, at) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** How far two colors stand apart, 1 to 21 (WCAG). */
export function contrast(a: string, b: string): number {
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** What can be read on this color: white, the dark ink, or black where neither is enough. */
export const inkOn = (color: string): string =>
  ["#ffffff", "#191b38"].find((ink) => contrast(color, ink) >= 4.5) ?? "#000000";

/** The same color, darker until it can be read on white. */
export function darkEnough(color: string): string {
  let hex = color;
  for (let i = 0; i < 40 && contrast(hex, "#ffffff") < 4.5; i += 1)
    hex = `#${[1, 3, 5]
      .map((at) =>
        Math.floor(channel(hex, at) * 0.93)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  return hex;
}
