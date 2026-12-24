// Texts a client writes once, with [words in brackets] that are filled in for each person.

const BRACKETS = /\[([^\][]*)\]/g;
const plain = (word: string) => word.trim().toLowerCase();

/** The text for one person. A [word] nothing fills in stays as it is. */
export function fillText(text: string, words: Record<string, string>): string {
  return text.replace(BRACKETS, (whole, word: string) => {
    const key = plain(word);
    return Object.hasOwn(words, key) ? (words[key] ?? whole) : whole;
  });
}

/** The first [word] in a text that is not one of `allowed`, or null. */
export function unknownWord(text: string, allowed: readonly string[]): string | null {
  for (const [whole, word] of text.matchAll(BRACKETS)) {
    if (!allowed.includes(plain(word ?? ""))) return whole;
  }
  return null;
}
