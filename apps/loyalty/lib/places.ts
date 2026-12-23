import { type Step, stepSentence } from "./card";
import type { Currency } from "@corex/core/money";
import type { Words } from "./business";

/**
 * Names for new QR codes: "Bar" alone, or "Table 5" to "Table 9" after the highest number
 * in use. Null when the single name is taken.
 */
export function newLabels(label: string, count: number, taken: string[]): string[] | null {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  if (count === 1) return used.has(label.toLowerCase()) ? null : [label];
  const start = `${label.toLowerCase()} `;
  const numbers = taken
    .map((t) => t.toLowerCase())
    .filter((t) => t.startsWith(start) && /^\d+$/.test(t.slice(start.length)))
    .map((t) => Number(t.slice(start.length)));
  const last = Math.max(0, ...numbers);
  return Array.from({ length: count }, (_, i) => `${label} ${last + i + 1}`);
}

/** The line that makes a guest scan: "Eat with us, and the 5th visit is half price." */
export function inviteLine(
  steps: Step[],
  orgName: string,
  currency: Currency,
  words: Pick<Words, "invite" | "visit">,
): string {
  const first = steps[0];
  return first
    ? `${words.invite}, and ${stepSentence(first, currency, words)}.`
    : `Collect stamps at ${orgName}.`;
}

/** "Table 2" before "Table 10". */
export const byLabel = (a: { label: string }, b: { label: string }) =>
  a.label.localeCompare(b.label, "en", { numeric: true });
