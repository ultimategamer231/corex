/** Characters with a meaning in a PostgREST filter are dropped from the search text. */
export function cleanSearch(text: string): string {
  return text
    .replace(/[,()%*\\:."'_]/g, " ")
    .trim()
    .slice(0, 60);
}

/** Digits as they are stored: "0770 001" finds "+231770001...". Null when it is a name. */
export function phonePart(term: string): string | null {
  const digits = term.replace(/[\s+-]/g, "");
  return /^\d{3,}$/.test(digits) ? digits.replace(/^0/, "") : null;
}
