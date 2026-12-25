import { z } from "zod";

/** A text that is cut rather than refused, so that old or odd work always opens. */
export const savedText = (longest: number) =>
  z
    .string()
    .catch("")
    .transform((value) => value.slice(0, longest));

export const savedColor = z.string().regex(/^#[0-9a-f]{6}$/);

/** A day as "2026-12-28", or "" for none. A day that does not exist becomes "". */
export const savedDay = z
  .string()
  .refine((day) => isDay(day))
  .catch("");

export function isDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
}
