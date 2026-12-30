// Where the books live in this browser (IndexedDB), and how every piece is locked. Four boxes:
// `plain` says which device this is and holds nothing about the business; `pieces` is the copy,
// `work` what was not sent yet, `photos` its photos. The last three are locked with AES-GCM and
// the key of one person, which the server gives to nobody else (docs/finance-plan.md, FIN-86).

// Not "corex-finance-...": those are the outboxes, and they are cleared on their own.
const NAME = "corex-books";
export type Box = "plain" | "pieces" | "work" | "photos";
const BOXES: readonly Box[] = ["plain", "pieces", "work", "photos"];

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The device could not read"));
  });

let opened: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      // Version 1 was only ever tried out: its copy is fetched again.
      for (const old of [...db.objectStoreNames]) db.deleteObjectStore(old);
      for (const box of BOXES) db.createObjectStore(box);
    };
    request.onsuccess = () => {
      const db = request.result;
      const gone = () => {
        db.close();
        opened = null;
      };
      db.onversionchange = gone;
      db.onclose = gone;
      resolve(db);
    };
    request.onerror = () => {
      opened = null;
      reject(request.error ?? new Error("The device could not open its storage"));
    };
  });
  return opened;
}

export const getOne = async <T>(box: Box, name: string): Promise<T | null> =>
  ((await done((await open()).transaction(box).objectStore(box).get(name))) as T | undefined) ??
  null;
export const getAll = async <T>(box: Box): Promise<T[]> =>
  (await done((await open()).transaction(box).objectStore(box).getAll())) as T[];
export const namesIn = async (box: Box): Promise<string[]> =>
  (await done((await open()).transaction(box).objectStore(box).getAllKeys())) as string[];

export type Change =
  { box: Box; name: string; value: unknown } | { box: Box; name: string; remove: true };
/** Everything together, or nothing: a number, its place in the line and the work itself. */
export async function change(changes: readonly Change[]): Promise<void> {
  if (changes.length === 0) return;
  const boxes = [...new Set(changes.map((c) => c.box))];
  // "strict": on the disk before the person reads "saved", also when the battery is empty then.
  const tx = (await open()).transaction(boxes, "readwrite", { durability: "strict" });
  const finished = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("The device could not save"));
  });
  for (const c of changes) {
    const box = tx.objectStore(c.box);
    if ("remove" in c) box.delete(c.name);
    else box.put(c.value, c.name);
  }
  await finished;
}

/** One at a time over all windows, so nobody writes over the work of another one. */
export const alone = <T>(task: () => Promise<T>): Promise<T> =>
  navigator.locks.request(NAME, task) as Promise<T>;

// The lock ------------------------------------------------------------------------------------------

export type Bytes = Uint8Array<ArrayBuffer>;
export type Sealed = { iv: Bytes; data: ArrayBuffer };

export const bytesOf = (hex: string): Bytes =>
  new Uint8Array((hex.match(/../g) ?? []).map((pair) => parseInt(pair, 16)));
export function toBase64(data: ArrayBuffer | Bytes): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192)
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
export const fromBase64 = (text: string): Bytes =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** This browser can use the key, but no script can read it again. */
export const keyFrom = (raw: Bytes): Promise<CryptoKey> =>
  crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);

// The name is part of the lock, so a piece cannot be put in the place of another one.
const way = (iv: Bytes, name: string) => ({
  name: "AES-GCM",
  iv,
  additionalData: new TextEncoder().encode(name),
});
export async function sealBytes(key: CryptoKey, name: string, data: Bytes): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, data: await crypto.subtle.encrypt(way(iv, name), key, data) };
}
export const unsealBytes = async (key: CryptoKey, name: string, { iv, data }: Sealed) =>
  new Uint8Array(await crypto.subtle.decrypt(way(iv, name), key, data));

export const seal = (key: CryptoKey, name: string, value: unknown): Promise<Sealed> =>
  sealBytes(key, name, new TextEncoder().encode(JSON.stringify(value)));
export const unseal = async <T>(key: CryptoKey, name: string, sealed: Sealed): Promise<T> =>
  JSON.parse(new TextDecoder().decode(await unsealBytes(key, name, sealed))) as T;
