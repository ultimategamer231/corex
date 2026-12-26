// The letters a document can use, loaded once and kept for work without internet.
import { type Font, readFont } from "./font";

const VERSION = 1;

/** Letter styles a look can ask for. */
export type Face =
  "sans-400" | "sans-600" | "sans-700" | "display-700" | "display-800" | "serif-400" | "serif-700";
export type FontFile = Face | "sans-400-more" | "sans-600-more" | "sans-700-more";

/** Where a letter is looked for, in this order. Only Corex Sans has every Latin letter. */
export const chain: Record<Face, FontFile[]> = {
  "sans-400": ["sans-400", "sans-400-more"],
  "sans-600": ["sans-600", "sans-600-more"],
  "sans-700": ["sans-700", "sans-700-more"],
  "display-700": ["display-700", "sans-700", "sans-700-more"],
  "display-800": ["display-800", "sans-700", "sans-700-more"],
  "serif-400": ["serif-400", "sans-400", "sans-400-more"],
  "serif-700": ["serif-700", "sans-700", "sans-700-more"],
};

const loaded = new Map<FontFile, Font>();
const loading = new Map<FontFile, Promise<void>>();

export const fontPath = (file: FontFile) => `/fonts/${file}.v${VERSION}.ttf`;
export const fontOf = (file: FontFile): Font | undefined => loaded.get(file);

/** For tests, which read the files from disk. */
export function addFont(file: FontFile, data: ArrayBuffer) {
  loaded.set(file, readFont(data));
}

async function load(file: FontFile) {
  const answer = await fetch(fontPath(file));
  if (!answer.ok) throw new Error(`The letters could not be loaded (${answer.status})`);
  addFont(file, await answer.arrayBuffer());
}

/** Loads the missing ones. A failure, such as no internet, can be tried again. */
export async function loadFonts(files: Iterable<FontFile>): Promise<void> {
  await Promise.all(
    [...files].map(async (file) => {
      if (loaded.has(file)) return;
      const running = loading.get(file) ?? load(file).finally(() => loading.delete(file));
      loading.set(file, running);
      await running;
    }),
  );
}
