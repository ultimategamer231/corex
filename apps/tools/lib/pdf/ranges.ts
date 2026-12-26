// "1-3, 5" as people write the pages they need, and back.

/** The pages in the order of the file, counted from 1; null when it is not to be understood. */
export function readRanges(text: string, count: number): number[] | null {
  const found = new Set<number>();
  // Between two numbers a phone may write any dash.
  const parts = text
    .replace(/\s*(?:[-\u2010-\u2015\u2212]|\bto\b)\s*/gi, "-")
    .replace(/\band\b/gi, ",")
    .split(/[\s,;.]+/)
    .filter(Boolean);
  for (const part of parts) {
    const match = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(part);
    if (!match) return null;
    const [a, b] = [Number(match[1]), Number(match[2] ?? match[1])];
    const [from, to] = [Math.min(a, b), Math.max(a, b)];
    if (from < 1 || to > count) return null;
    for (let page = from; page <= to; page++) found.add(page);
  }
  return [...found].sort((a, b) => a - b);
}

/** [1, 2, 3, 5] becomes "1-3, 5". */
export function writeRanges(pages: number[]): string {
  const parts: [from: number, to: number][] = [];
  for (const page of [...pages].sort((a, b) => a - b)) {
    const last = parts.at(-1);
    if (last && page === last[1] + 1) last[1] = page;
    else parts.push([page, page]);
  }
  return parts.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(", ");
}
