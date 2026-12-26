// The pages of a job as a plain list: move, turn, delete, and undo.

/** One page of the new file: which opened file it comes from, and which page of it. */
export type OrderPage = {
  id: string;
  file: number;
  /** Counted from 0. */
  page: number;
  /** How far the person turned it, clockwise: 0, 90, 180 or 270. */
  turn: number;
};

export const pagesOf = (file: number, count: number): OrderPage[] =>
  Array.from({ length: count }, (_, page) => ({ id: `${file}-${page}`, file, page, turn: 0 }));

/** Puts a page at a place, counted from 0. A place outside of the list is its nearest end. */
export function movePage<Item extends { id: string }>(
  pages: Item[],
  id: string,
  to: number,
): Item[] {
  const from = pages.findIndex((page) => page.id === id);
  const page = pages[from];
  const place = Math.max(0, Math.min(pages.length - 1, to));
  if (!page || place === from) return pages;
  const others = pages.toSpliced(from, 1);
  return others.toSpliced(place, 0, page);
}

export const turnPage = <Item extends { id: string; turn: number }>(
  pages: Item[],
  id: string,
): Item[] =>
  pages.map((page) => (page.id === id ? { ...page, turn: (page.turn + 90) % 360 } : page));

export const deletePage = <Item extends { id: string }>(pages: Item[], id: string): Item[] =>
  pages.filter((page) => page.id !== id);

/** What the person did last, in words, with the list as it was before. */
export type Past<Item> = { pages: Item[]; words: string };

const MOST_STEPS = 50;
export const remember = <Item>(past: Past<Item>[], step: Past<Item>): Past<Item>[] =>
  [...past, step].slice(-MOST_STEPS);
