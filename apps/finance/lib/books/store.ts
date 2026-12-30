// Where the copy of the books lives in the browser (IndexedDB). Every piece is locked with
// AES-GCM before it is written. The key can be used by this browser but not read or copied; from
// block F11 on it is locked itself with a fingerprint, a face or a password (FIN-86).
import { type Answer, addAnswer, EMPTY, type Month, type Overview } from "./copy";

// Not "corex-finance-...": those are the outboxes, and they are cleared on their own.
const NAME = "corex-books";
type Locked = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer };

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The device could not read"));
  });
const finished = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("The device could not save"));
  });

let opened: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      for (const store of ["keys", "pieces"]) request.result.createObjectStore(store);
    };
    request.onsuccess = () => {
      // Another window removes the copy, for example because somebody signs out.
      request.result.onversionchange = () => {
        request.result.close();
        opened = null;
      };
      resolve(request.result);
    };
    request.onerror = () => {
      opened = null;
      reject(request.error ?? new Error("The device could not open its storage"));
    };
  });
  return opened;
}

async function key(): Promise<CryptoKey> {
  const db = await open();
  const found = (await done(db.transaction("keys").objectStore("keys").get("books"))) as
    CryptoKey | undefined;
  if (found) return found;
  const made = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
  const tx = db.transaction("keys", "readwrite");
  tx.objectStore("keys").put(made, "books");
  await finished(tx);
  return made;
}

async function lock(k: CryptoKey, name: string, value: unknown): Promise<Locked> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    // The name is part of the lock, so a piece cannot be put in the place of another.
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(name) },
    k,
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return { iv, data };
}

async function read<T>(k: CryptoKey, name: string): Promise<T | null> {
  const piece = (await done(
    (await open()).transaction("pieces").objectStore("pieces").get(name),
  )) as Locked | undefined;
  if (!piece) return null;
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: piece.iv, additionalData: new TextEncoder().encode(name) },
    k,
    piece.data,
  );
  return JSON.parse(new TextDecoder().decode(data)) as T;
}

/** One at a time over all windows, so nobody writes over the work of another one. */
export const alone = <T>(task: () => Promise<T>): Promise<T> =>
  navigator.locks.request(NAME, task) as Promise<T>;

export const readOverview = () => readPiece<Overview>("overview");
export async function readMonths(names: readonly string[]): Promise<Map<string, Month>> {
  const k = await key();
  const months = await Promise.all(names.map((name) => read<Month>(k, `month:${name}`)));
  return new Map(names.map((name, i) => [name, months[i] ?? []]));
}

/** Keeps one answer of the server: its months and the overview together, or nothing. */
export async function keepAnswer(answer: Answer): Promise<Overview> {
  const k = await key();
  const { overview, months } = addAnswer((await read<Overview>(k, "overview")) ?? EMPTY, answer);
  const old = await readMonths([...months.keys()]);
  const pieces = await Promise.all([
    ...[...months].map(async ([month, entries]) => {
      const name = `month:${month}`;
      return [name, await lock(k, name, [...(old.get(month) ?? []), ...entries])] as const;
    }),
    (async () => ["overview", await lock(k, "overview", overview)] as const)(),
  ]);
  const tx = (await open()).transaction("pieces", "readwrite");
  for (const [name, piece] of pieces) tx.objectStore("pieces").put(piece, name);
  await finished(tx);
  return overview;
}

export const readPiece = async <T>(name: string): Promise<T | null> => read<T>(await key(), name);
export async function keepPiece(name: string, value: unknown): Promise<void> {
  const piece = await lock(await key(), name, value);
  const tx = (await open()).transaction("pieces", "readwrite");
  tx.objectStore("pieces").put(piece, name);
  await finished(tx);
}

/** Removes the copy with its key. Work that was not sent is somewhere else and stays. */
export async function forgetBooks(): Promise<void> {
  if (opened) (await opened).close();
  opened = null;
  await done(indexedDB.deleteDatabase(NAME));
}
