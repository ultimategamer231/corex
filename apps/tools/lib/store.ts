// Everything a person makes is kept here, on their own device, and nowhere else (TOOL-01,
// TOOL-04). Two shelves in the browser's own database: "drafts" for unfinished work and
// settings under a fixed name, "documents" for saved invoices and receipts.
import { isPhone } from "./device";

/**
 * starting: not known yet. ask: a computer, and nobody said whose it is; nothing is
 * written. keep: saved while typing. memory: a shared computer; nothing is written and
 * closing the page ends everything. failed: the browser refuses to save.
 */
export type Keeping = "starting" | "ask" | "keep" | "memory" | "failed";

export type SavedDocument = { id: string };
type Shelf = "drafts" | "documents";

const DATABASE = "corex-tools";
/** Set only after "It is mine" on a computer. */
const OWN_KEY = "corex-tools-own";
const CHANNEL = "corex-tools";

let keeping: Keeping = "starting";
let version = 0;
const listeners = new Set<() => void>();
const memory: Record<Shelf, Map<string, unknown>> = { drafts: new Map(), documents: new Map() };
let database: Promise<IDBDatabase> | null = null;
let channel: BroadcastChannel | null = null;

function changed() {
  version++;
  for (const listener of listeners) listener();
}

export function subscribeStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const storeVersion = () => version;
export const currentKeeping = () => keeping;

function setKeeping(next: Keeping) {
  if (keeping === next) return;
  keeping = next;
  changed();
}

function open(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("drafts");
      request.result.createObjectStore("documents");
    };
    request.onsuccess = () => {
      const db = request.result;
      // Another tab clears everything: let go, so that it can.
      const forget = () => {
        db.close();
        database = null;
      };
      db.onversionchange = forget;
      db.onclose = forget;
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("The browser cannot save"));
    request.onblocked = () => reject(new Error("The browser cannot save"));
  }).catch((error: unknown) => {
    database = null;
    throw error;
  });
  return database;
}

/** One change on the device. It counts only when the browser says the whole of it is done. */
async function onDevice<T>(
  mode: IDBTransactionMode,
  work: (shelf: (name: Shelf) => IDBObjectStore) => IDBRequest<T> | undefined,
): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(["drafts", "documents"], mode);
    const request = work((name) => transaction.objectStore(name));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = () => reject(transaction.error ?? new Error("Not saved"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Not saved"));
  });
}

let started: Promise<void> | null = null;

/** Finds out once per page whether work may be saved here. */
export function startStore(): Promise<void> {
  started ??= (async () => {
    listen();
    let own: boolean;
    try {
      own = isPhone() || localStorage.getItem(OWN_KEY) === "1";
    } catch {
      setKeeping("failed");
      return;
    }
    if (!own) {
      setKeeping("ask");
      return;
    }
    await keepHere();
  })();
  return started;
}

async function keepHere() {
  try {
    await open();
    setKeeping("keep");
    // Asks the browser not to remove the work when space runs short. No answer is needed.
    void navigator.storage?.persist?.().catch(() => undefined);
  } catch {
    setKeeping("failed");
  }
}

/** The answer to "Is this your own computer?" */
export async function answerOwn(own: boolean): Promise<void> {
  if (own) {
    try {
      localStorage.setItem(OWN_KEY, "1");
    } catch {
      setKeeping("failed");
      return;
    }
    await keepHere();
    if (currentKeeping() !== "keep") return;
    // Typing goes on meanwhile: a newer change removes its older one from memory (put).
    for (const shelf of ["drafts", "documents"] as const)
      for (const key of [...memory[shelf].keys()]) {
        const value = memory[shelf].get(key);
        if (memory[shelf].delete(key)) await put(shelf, key, value);
      }
    changed();
    return;
  }
  const before = keeping;
  // From here on nothing new is written; what was saved goes on in the open pages only.
  setKeeping("memory");
  const saved: Saved = { drafts: [], documents: [] };
  if (before === "keep")
    for (const shelf of ["drafts", "documents"] as const)
      // Work that cannot be read cannot be taken along. It must go from this computer all the same.
      saved[shelf] = await deviceEntries(shelf).catch(() => []);
  remember(saved);
  channel?.postMessage({ shared: saved });
  await wipeDevice().catch(async () => {
    forgetOwn();
    await wipeWhole();
    // It is gone now, so nothing is kept here and the bar may say so.
    setKeeping("memory");
  });
}

type Saved = Record<Shelf, [string, unknown][]>;

/** Takes over what was on the device. What this page has itself is newer. */
function remember(saved: Saved) {
  for (const shelf of ["drafts", "documents"] as const)
    for (const [key, value] of saved[shelf])
      if (!memory[shelf].has(key)) memory[shelf].set(key, value);
}

async function put(shelf: Shelf, key: string, value: unknown): Promise<void> {
  if (keeping !== "keep") {
    memory[shelf].set(key, value);
    return;
  }
  memory[shelf].delete(key);
  try {
    await open();
    // Meanwhile somebody may have said, also in another tab, that this computer is shared.
    if (currentKeeping() !== "keep") {
      if (!memory[shelf].has(key)) memory[shelf].set(key, value);
      return;
    }
    await onDevice("readwrite", (s) => s(shelf).put(value, key));
  } catch (error) {
    // Full or refused: the work goes on in this page, and the bar at the top says so.
    memory[shelf].set(key, value);
    setKeeping("failed");
    throw error;
  }
}

async function deviceEntries(shelf: Shelf): Promise<[string, unknown][]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const store = db.transaction(shelf).objectStore(shelf);
    const keys = store.getAllKeys();
    const values = store.getAll();
    values.onsuccess = () =>
      resolve(keys.result.map((key, i) => [String(key), values.result[i] as unknown]));
    values.onerror = () => reject(values.error ?? new Error("Not readable"));
  });
}

async function entries(shelf: Shelf, onUnread?: () => void): Promise<[string, unknown][]> {
  let saved: [string, unknown][] = [];
  if (keeping === "keep" || keeping === "failed")
    try {
      saved = await deviceEntries(shelf);
    } catch {
      setKeeping("failed");
      onUnread?.();
    }
  return [...new Map([...saved, ...memory[shelf].entries()]).entries()];
}

/** Unfinished work or a setting, as it was saved. Check its shape before using it. */
export async function readDraft(key: string): Promise<unknown> {
  await startStore();
  if (memory.drafts.has(key)) return memory.drafts.get(key);
  // What was saved before the browser refused something is still there.
  if (keeping !== "keep" && keeping !== "failed") return undefined;
  try {
    return await onDevice<unknown>("readonly", (s) => s("drafts").get(key));
  } catch {
    setKeeping("failed");
    return undefined;
  }
}

export async function writeDraft(key: string, value: unknown): Promise<void> {
  await startStore();
  await put("drafts", key, value);
}

/** Also from a full device: removing is how somebody makes room there. */
async function remove(shelf: Shelf, key: string): Promise<void> {
  await startStore();
  memory[shelf].delete(key);
  if (keeping === "failed") {
    // A browser that opens nothing has nothing to remove either.
    const db = await open().catch(() => null);
    if (db) await onDevice("readwrite", (s) => s(shelf).delete(key));
  } else if (keeping === "keep") await onDevice("readwrite", (s) => s(shelf).delete(key));
  changed();
}

export const removeDraft = (key: string) => remove("drafts", key);

export async function readDocuments(): Promise<unknown[]> {
  await startStore();
  return (await entries("documents")).map(([, value]) => value);
}

export async function writeDocument(document: SavedDocument): Promise<void> {
  await startStore();
  await put("documents", document.id, document);
  changed();
}

export const removeDocument = (id: string) => remove("documents", id);

/** Everything that is kept, for the list before clearing and for the backup file. */
export async function readEverything(): Promise<{
  drafts: Record<string, unknown>;
  documents: unknown[];
  /** False when the browser did not let us read what is saved: something may be missing. */
  whole: boolean;
}> {
  await startStore();
  let whole = true;
  const unread = () => {
    whole = false;
  };
  const drafts = Object.fromEntries(await entries("drafts", unread));
  const documents = (await entries("documents", unread)).map(([, value]) => value);
  return { drafts, documents, whole };
}

/** The next visitor is asked again whose computer this is. */
function forgetOwn() {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith("corex-tools")) localStorage.removeItem(key);
  } catch {
    // A browser without this place has nothing in it either.
  }
}

async function wipeDevice() {
  try {
    // Emptied first: removing the database itself can wait for another open tab.
    await onDevice("readwrite", (s) => {
      s("drafts").clear();
      s("documents").clear();
      return undefined;
    });
    (await open()).close();
    database = null;
    indexedDB.deleteDatabase(DATABASE);
    forgetOwn();
  } catch {
    setKeeping("failed");
    throw new Error("The browser refused to clear the saved work");
  }
}

/** "Clear everything": removes all of it, here and in every other open tab. */
export async function clearEverything(): Promise<void> {
  await startStore();
  try {
    if (keeping === "keep") await wipeDevice();
    // Here the browser does not save, or no longer. Something older may still be there.
    else if (keeping === "failed") await wipeDevice().catch(wipeWhole);
  } finally {
    // Whatever the browser says, this page and the other tabs forget it.
    forgetMemory();
    channel?.postMessage("cleared");
  }
}

/** The last way, for a database that does not open. Without one there is nothing to clear. */
async function wipeWhole() {
  if (typeof indexedDB === "undefined") return;
  // A browser that cannot list them may have one, so it is removed without looking.
  const there = await indexedDB.databases?.().catch(() => undefined);
  if (there && !there.some(({ name }) => name === DATABASE)) return;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE);
    request.onsuccess = () => resolve();
    request.onerror = request.onblocked = () => reject(new Error("Not cleared"));
  });
}

function forgetMemory() {
  memory.drafts.clear();
  memory.documents.clear();
  started = null;
  keeping = "starting";
  clears++;
  changed();
  void startStore();
}

/** Counts up at every clearing, so that open forms start again and do not save old text. */
let clears = 0;
export const clearCount = () => clears;

let returns = 0;
/** Goes up when a backup was put back: open forms look for their work again. */
export const returnCount = () => returns;
function workReturned() {
  returns++;
  changed();
}
export function tellWorkReturned() {
  workReturned();
  channel?.postMessage("returned");
}

function listen() {
  if (channel || typeof BroadcastChannel === "undefined") return;
  channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event: MessageEvent<"cleared" | "returned" | { shared: Saved }>) => {
    if (event.data === "cleared") {
      forgetMemory();
      return;
    }
    if (event.data === "returned") {
      workReturned();
      return;
    }
    // Another tab said that this computer is shared: this one stops saving too.
    const kept = keeping === "keep";
    remember(event.data.shared);
    setKeeping("memory");
    // A change that was on its way when the message came is removed again.
    if (kept) void wipeDevice().catch(() => undefined);
  };
}
