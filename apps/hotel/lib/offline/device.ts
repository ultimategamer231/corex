// What is kept on the device, and the talk with the server that keeps it fresh. Only for the
// browser. Everything about guests is in one cache, which signing out and a session that ended
// remove (packages/core offline). Work that was not sent is in the outbox and always stays.
import { waitingRecords } from "@corex/core/offline";
import { decodeItem, type SyncResponse } from "@corex/core/offline/transport";
import type { OutboxItem } from "@corex/core/offline";
import type { Copy, DeviceFile, Me, Work } from "./types";
import { isWorkKind } from "./work";

export const APP = "hotel";
const CACHE = "hotel-desk";
const FILE = "/hotel-desk.json";
/** Nothing about a guest: these two stay when somebody signs out. */
const RECEIPTS = "corex-hotel-receipts";
const HEARD = "corex-hotel-heard";

/** One at a time over all tabs, so nobody writes over the work of another tab. */
export const alone = <T>(task: () => Promise<T>): Promise<T> =>
  navigator.locks.request("corex-hotel-desk", task) as Promise<T>;

export async function readFile(): Promise<DeviceFile | null> {
  const found = await (await caches.open(CACHE)).match(FILE);
  return found ? ((await found.json()) as DeviceFile) : null;
}

export async function writeFile(file: DeviceFile): Promise<void> {
  const body = new Response(JSON.stringify(file), {
    headers: { "Content-Type": "application/json" },
  });
  await (await caches.open(CACHE)).put(FILE, body);
}

const asWork = (item: OutboxItem): Work[] =>
  isWorkKind(item.table)
    ? [{ id: item.id, kind: item.table, at: item.payload.at, data: item.payload.data } as Work]
    : [];

/**
 * Everything done here that the copy may not know: what this device still has to send, of
 * everybody who worked on it, and what was sent since the copy was made.
 */
export async function workOf(file: DeviceFile): Promise<Work[]> {
  const all = new Map(file.work.map((w) => [w.id, w]));
  for (const item of await waitingRecords(APP)) for (const w of asWork(item)) all.set(w.id, w);
  return [...all.values()].sort((a, b) => a.at.localeCompare(b.at));
}

export const rememberedReceipt = (computer: number): number => {
  const [d, n] = (localStorage.getItem(RECEIPTS) ?? "").split("-").map(Number);
  return d === computer && n ? n : 0;
};
export const rememberReceipt = (computer: number, n: number) =>
  localStorage.setItem(RECEIPTS, `${computer}-${n}`);

/** When the server answered last. */
export const heardAt = (): Date | null => {
  const at = Number(localStorage.getItem(HEARD));
  return at ? new Date(at) : null;
};

export type Answer = "ok" | "signed-out" | "cut";

async function ask(path: string, init: RequestInit, seconds: number): Promise<Response | null> {
  try {
    return await fetch(path, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(seconds * 1000),
      ...init,
    });
  } catch {
    return null;
  }
}

/** Says that this device is there, and stores a new copy when the server has one. */
export async function talk(me: Me): Promise<Answer> {
  if (!navigator.onLine) return "cut";
  // Again after a new copy: only then does the server know that the device has it.
  for (let round = 0; round < 3; round++) {
    const file = await readFile();
    const mine = file?.me.id === me.id ? file.copy : null;
    const waiting = await waitingRecords(APP);
    const asked = Date.now();
    const response = await ask(
      "/api/desk",
      {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: mine?.kind === "desk" ? mine.version : null,
          day: mine?.kind === "desk" ? mine.day : null,
          stamp: mine ? (mine.kind === "desk" ? mine.stamp : mine.at) : null,
          waiting: waiting.length,
        }),
      },
      12,
    );
    if (response?.type === "opaqueredirect") return "signed-out";
    if (!response?.ok) return "cut";
    localStorage.setItem(HEARD, String(Date.now()));
    const answer = (await response.json()) as { stamp: string | null; copy?: Copy | null };
    if (answer.stamp === null || answer.copy === null) {
      // This is not a front desk computer (any more).
      await caches.delete(CACHE);
      return "ok";
    }
    const { copy } = answer;
    if (!copy) return "ok";
    const unsent = new Set(waiting.map((w) => w.id));
    const known = new Set(file?.work.map((w) => w.id));
    await alone(async () => {
      const work = (await readFile())?.work ?? [];
      await writeFile({
        me,
        copy,
        offset: Date.parse(copy.at) - asked,
        // What had been sent before the copy was made is in the copy.
        work: work.filter((w) => unsent.has(w.id) || !known.has(w.id)),
      });
    });
    if (copy.kind === "house") return "ok";
  }
  return "ok";
}

let stuck: { id: string; until: number } | null = null;

/**
 * Sends one line of work. They go in the order in which they happened, so after one that did
 * not arrive the others of this round wait: a payment never comes before its guest.
 */
export async function sendWork(form: FormData): Promise<SyncResponse> {
  const { id } = decodeItem(form);
  if (stuck && stuck.id !== id && Date.now() < stuck.until) {
    stuck.until = Date.now() + 3000;
    return { status: "error", message: "Waits for the line before it." };
  }
  const response = await ask("/api/desk/entries", { body: form }, 25);
  const result: SyncResponse =
    response?.type === "opaqueredirect"
      ? { status: "error", message: "Sign in again to send this." }
      : response?.ok
        ? ((await response.json()) as SyncResponse)
        : { status: "error", message: "There is no internet yet." };
  stuck = result.status === "error" ? { id, until: Date.now() + 3000 } : null;
  return result;
}
