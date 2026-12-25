import { z } from "zod";

/** Room numbers as people type them: "101-110, 112, Annex 1". */
export function roomNumbers(text: string): string[] | null {
  const out: string[] = [];
  for (const part of text.split(",").map((p) => p.trim().replace(/\s+/g, " "))) {
    if (!part) continue;
    const range = /^(\d{1,4})\s?(?:-|to)\s?(\d{1,4})$/.exec(part);
    if (range) {
      const [, from = "", to = ""] = range;
      const count = Number(to) - Number(from);
      if (count < 0 || count > 99) return null;
      for (let i = 0; i <= count; i++)
        out.push(String(Number(from) + i).padStart(from.length, "0"));
    } else if (/^[A-Za-z0-9][A-Za-z0-9 -]{0,9}$/.test(part)) out.push(part);
    else return null;
  }
  return out.length > 0 && out.length <= 100 ? out : null;
}

export const roomNumbersField = z
  .string({ error: "Enter the room numbers" })
  .transform((v, ctx) => {
    const numbers = roomNumbers(v);
    if (numbers) return numbers;
    ctx.addIssue({
      code: "custom",
      message: "Enter numbers with a comma between them, for example 101-110, 112",
    });
    return z.NEVER;
  });

/** "Ground floor", "1st floor". */
export function floorName(floor: number): string {
  if (floor === 0) return "Ground floor";
  const tens = floor % 100;
  const suffix = tens > 10 && tens < 14 ? "th" : (["th", "st", "nd", "rd"][floor % 10] ?? "th");
  return `${floor}${suffix} floor`;
}

/** "101, 102, 103" in the order people count; "9" comes before "10". */
export const byNumber = (a: { number: string }, b: { number: string }) =>
  a.number.localeCompare(b.number, "en", { numeric: true });

/** Rooms in a line, runs shortened: "101 to 106, 202". */
export function roomRuns(numbers: readonly string[]): string {
  const runs: string[][] = [];
  for (const n of [...numbers].sort((a, b) => a.localeCompare(b, "en", { numeric: true }))) {
    const last = runs.at(-1)?.at(-1);
    if (last && /^\d+$/.test(last) && /^\d+$/.test(n) && Number(n) === Number(last) + 1)
      runs.at(-1)?.push(n);
    else runs.push([n]);
  }
  return runs
    .map((r) => (r.length > 2 ? `${r[0] ?? ""} to ${r.at(-1) ?? ""}` : r.join(", ")))
    .join(", ");
}
