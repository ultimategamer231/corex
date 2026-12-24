import { amountField } from "@corex/product/fields";
import { type Lines } from "./giving";

/** The database's own limit: ten billion in either currency. */
export const MAX_MINOR = 1_000_000_000_000n;
const amount = amountField("", { zero: true, max: MAX_MINOR });

/** The filled fields of a count; `wrong` when one of them is not an amount. */
export function countedLines(form: FormData): { lines: Lines; wrong: boolean } {
  const lines: Lines = {};
  let wrong = false;
  for (const [name, value] of form) {
    if (!name.startsWith("count:") || typeof value !== "string" || !value.trim()) continue;
    const parsed = amount.safeParse(value);
    if (parsed.success) lines[name.slice("count:".length)] = parsed.data;
    else wrong = true;
  }
  return { lines, wrong };
}
