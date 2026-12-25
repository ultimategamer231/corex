import { contrastRatio } from "@corex/ui/lib/contrast";

export { contrastRatio };

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (values: number[]) =>
  `#${values
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/** `share` percent of a color, the rest another one (white by default). */
export function mix(color: string, share: number, other = "#ffffff"): string {
  const [a, b] = [channels(color), channels(other)];
  return toHex(a.map((v, i) => (v * share + (b[i] ?? 0) * (100 - share)) / 100));
}

/** A "#rrggbb" color, or null. "#abc" and "abc123" are understood too. */
export function readColor(text: string): string | null {
  const clean = text.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(clean)) return `#${clean}`;
  if (/^[0-9a-f]{3}$/.test(clean)) return `#${[...clean].map((c) => c + c).join("")}`;
  return null;
}

/**
 * The color itself when it can be read against `ground`, otherwise the nearest darker one
 * that can (TOOL-23). The page tells the person when it was changed.
 */
export function darkEnough(color: string, ratio: number, ground = "#ffffff"): string {
  if (contrastRatio(color, ground) >= ratio) return color;
  let [low, high] = [0, 100];
  while (high - low > 0.5) {
    const middle = (low + high) / 2;
    if (contrastRatio(mix(color, middle, "#000000"), ground) >= ratio) low = middle;
    else high = middle;
  }
  return mix(color, low, "#000000");
}

/** White on a color where that reads well, otherwise whichever of the two reads better. */
export function inkOn(color: string, ink = "#1b1b1f"): string {
  const white = contrastRatio(color, "#ffffff");
  return white >= 4.5 || white >= contrastRatio(color, ink) ? "#ffffff" : ink;
}
