// The copy of the books on this device, opened for reading: its months are unlocked once and stay in
// memory until something new arrives or somebody else works here.
import { type Docs, type Month, type Overview, shareOf } from "./copy";
import { keyOf, readDocs, readMonth, readOverview, readSums, type Waiting } from "./device";
import { type Figures, figures } from "./figures";
import type { Lists } from "./lists";
import type { Sums } from "./sums";
import { waitingWork } from "./waiting";

export type Books = {
  book: Overview;
  has: Figures;
  /** So many entries wait on this device and are counted. */
  waits: number;
};

const once = <T>(read: (name: string) => Promise<T>) => {
  const kept = new Map<string, Promise<T>>();
  return (name: string) => {
    const known = kept.get(name) ?? read(name);
    kept.set(name, known);
    // What could not be read is asked again next time.
    known.catch(() => kept.delete(name));
    return known;
  };
};
type Open = {
  user: string;
  last: number;
  month: (name: string) => Promise<Month>;
  sums: (name: string) => Promise<Sums>;
  docs: (name: string) => Promise<Docs>;
};
let open: Open | null = null;

/**
 * Reads something from the books. New entries can arrive while it reads: then it reads again, so no
 * figure is ever half old and half new. Null when this device has no books of this person, and a
 * number when only so much of them has arrived: then nothing is added up.
 */
export async function readBooks<T>(
  user: string,
  /** `raw`: the lists as the server sent them; `lists`: with what waits here. */
  { raw, lists, waiting }: { raw: Lists; lists: Lists; waiting: readonly Waiting[] },
  read: (books: Books) => Promise<T>,
): Promise<{ found: T; books: Books } | number | null> {
  for (let tries = 0; ; tries += 1) {
    if (!keyOf(user)) {
      open = null;
      return null;
    }
    const book = await readOverview(user);
    if (!book) return null;
    if (book.last < book.of) return shareOf(book);
    if (open?.user !== user || open.last !== book.last)
      open = {
        user,
        last: book.last,
        month: once((m) => readMonth(user, m)),
        sums: once((m) => readSums(user, m)),
        docs: once((m) => readDocs(user, m)),
      };
    const { month, sums, docs } = open;
    const work = waitingWork(waiting, raw, book);
    const names = (list: { id: string; name: string }[], more: [string, string][] = []) =>
      new Map([...more, ...list.map((x): [string, string] => [x.id, x.name])]);
    const books: Books = {
      book,
      has: figures({
        book,
        month,
        sums,
        docs,
        contacts: names(lists.contacts, lists.others?.contacts),
        items: names(lists.items, lists.others?.items),
        waiting: work,
      }),
      waits: work.count,
    };
    const found = await read(books);
    if (tries === 3 || (await readOverview(user))?.last === book.last) return { found, books };
    open = null;
  }
}
