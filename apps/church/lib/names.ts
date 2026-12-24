/** "TOE" and "toe" become "Toe"; names that already mix letters stay as typed. */
export function tidyName(name: string): string {
  const text = name.replace(/\s+/g, " ").trim();
  if (text !== text.toUpperCase() && text !== text.toLowerCase()) return text;
  return text
    .toLowerCase()
    .replace(
      /(^|[\s'’-])(\p{L})/gu,
      (_, before: string, letter: string) => before + letter.toUpperCase(),
    );
}
