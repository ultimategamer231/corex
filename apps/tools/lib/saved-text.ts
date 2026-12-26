// "zod/mini" does the same as "zod" and is a fifth of its size: every tool page loads it.
import * as z from "zod/mini";

/** Without half signs: an emoji cut in the middle, which addresses and codes cannot hold. */
export const wholeSigns = (text: string): string => text.replace(/[\ud800-\udfff]/gu, "");
export const cutText = (text: string, longest: number): string =>
  wholeSigns(text.slice(0, longest));

/** A text that is cut rather than refused, so that old or odd work always opens. */
export const savedText = (longest: number) =>
  z.pipe(
    z.catch(z.string(), ""),
    z.transform((value) => cutText(value, longest)),
  );

export const savedColor = z.string().check(z.regex(/^#[0-9a-f]{6}$/));

export const savedYes = z.catch(z.boolean(), false);
/** One word of a list; anything else becomes the word that is given. */
export const savedChoice = <const T extends string>(words: readonly T[], otherwise: NoInfer<T>) =>
  z.catch(z.enum(words as [T, ...T[]]), () => otherwise);

/** A day as "2026-12-28", or "" for none. A day that does not exist becomes "". */
export const savedDay = z.catch(z.string().check(z.refine((day) => isDay(day))), "");

export function isDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
}
