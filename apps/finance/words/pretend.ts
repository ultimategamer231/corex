// A pretend language: every word of the product becomes longer and gets brackets, so a text
// that is not in this folder, or a place that is too small for a longer language, is seen at
// once. Switched on with NEXT_PUBLIC_WORDS=pretend at build time (FIN-93).

const SWAP: Record<string, string> = { a: "å", e: "ë", i: "ï", o: "ö", u: "ü", n: "ñ", c: "ç" };

export function pretendText(text: string): string {
  const swapped = text.replace(/[aeiounc]/g, (letter) => SWAP[letter] ?? letter);
  return `[${swapped}${"~".repeat(Math.ceil(text.length / 4))}]`;
}

/** The same words, all of them changed, also those made by functions. */
export function pretend<T>(words: T): T {
  if (typeof words === "string") return pretendText(words) as T;
  if (typeof words === "function")
    return ((...args: unknown[]) =>
      pretend((words as unknown as (...a: unknown[]) => unknown)(...args))) as T;
  if (Array.isArray(words)) return words.map((w: unknown) => pretend(w)) as T;
  if (words && typeof words === "object")
    return Object.fromEntries(Object.entries(words).map(([k, v]) => [k, pretend(v)])) as T;
  return words;
}
