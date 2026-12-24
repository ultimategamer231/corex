/** Lower case, no accents or punctuation, single spaces. */
function plain(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9$ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Everything one tool can be found by, prepared once. */
export function searchText(...parts: string[]): string {
  return plain(parts.join(" "));
}

/** Whether every word typed is in the tool's text, or is close to one ("loans", "fee"). */
export function matches(text: string, query: string): boolean {
  return plain(query)
    .split(" ")
    .filter(Boolean)
    .every((word) => text.includes(word) || (word.length > 3 && text.includes(singular(word))));
}

function singular(word: string): string {
  return word.replace(/(ies|s)$/, (end) => (end === "ies" ? "y" : ""));
}
