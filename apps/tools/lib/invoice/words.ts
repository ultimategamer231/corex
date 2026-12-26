// The amount in words on a receipt (TOOL-12): "Three hundred ninety-seven US dollars and ten
// cents". Always counted from the cents, so it can never say something else than the number.
import type { Currency } from "@corex/core/money";

const ONES =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const GROUPS = ["", " thousand", " million", " billion"];
const NAMES: Record<Currency, string> = { USD: "US", LRD: "Liberian" };

function belowThousand(n: number): string {
  const words: string[] = [];
  if (n >= 100) words.push(`${ONES[Math.floor(n / 100)] ?? ""} hundred`);
  const rest = n % 100;
  if (rest >= 20) {
    const one = rest % 10;
    words.push(`${TENS[Math.floor(rest / 10) - 2] ?? ""}${one ? `-${ONES[one] ?? ""}` : ""}`);
  } else if (rest > 0) words.push(ONES[rest] ?? "");
  return words.join(" ");
}

function wholeNumber(n: bigint): string {
  if (n === 0n) return "zero";
  const words: string[] = [];
  for (let group = GROUPS.length - 1; group >= 0; group -= 1) {
    const part = Number((n / 1000n ** BigInt(group)) % 1000n);
    if (part) words.push(belowThousand(part) + (GROUPS[group] ?? ""));
  }
  return words.join(" ");
}

/** For amounts from zero to 999,999,999.99. */
export function amountInWords(cents: bigint, currency: Currency): string {
  const dollars = cents / 100n;
  const rest = cents % 100n;
  const name = NAMES[currency];
  const parts: string[] = [];
  if (dollars > 0n || rest === 0n)
    parts.push(`${wholeNumber(dollars)} ${name} ${dollars === 1n ? "dollar" : "dollars"}`);
  if (rest > 0n)
    // Cents alone still say of which dollar.
    parts.push(
      `${wholeNumber(rest)} ${dollars ? "" : `${name} `}${rest === 1n ? "cent" : "cents"}`,
    );
  const words = parts.join(" and ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
