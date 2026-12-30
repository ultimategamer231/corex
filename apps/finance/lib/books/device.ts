// The device and its copy of the books: getting what is new, writing work down, sending it.
// Only for the browser.
import type { OutboxItem } from "@corex/core/offline";
import { decodeItem, encodeItem, type SyncResponse } from "@corex/core/offline/transport";
import type { Answer } from "./copy";
import { alone, forgetBooks, keepAnswer, keepPiece, readOverview, readPiece } from "./store";
import { type Work, WORK_TABLE } from "./work";
import { invoiceName } from "@/lib/invoice-name";
import { words } from "@/words";

const W = words.device.problems;

export type Lists = {
  money: { id: string; name: string; currency: string }[];
  costs: { id: string; name: string }[];
  customers: { id: string; name: string }[];
  /** The account that invoices without internet go to. */
  sales: string;
  country: string;
  timezone: string;
};
/** Who this device is, and the last numbers it gave away. */
export type Device = {
  id: string;
  name: string;
  series: string;
  seq: number;
  invoice: number;
  user: string;
  /** When the server answered last. */
  heard: string;
  lists: Lists;
};
export const readDevice = () => readPiece<Device>("device");
const keepDevice = (device: Device) => keepPiece("device", device);

export async function startDevice(d: Pick<Device, "id" | "name" | "series" | "user">) {
  await alone(async () => {
    await forgetBooks();
    const lists = { money: [], costs: [], customers: [], sales: "", country: "", timezone: "UTC" };
    await keepDevice({ ...d, seq: 0, invoice: 0, heard: new Date().toISOString(), lists });
  });
}

const post = (path: string, init: RequestInit, seconds: number) =>
  fetch(path, {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(seconds * 1000),
    ...init,
  }).catch(() => null);

/** Tells every part of the page that the copy is another one now. */
export const BOOKS_CHANGED = "corex-books-changed";

/** Gets everything that is new, for this person. */
export async function getNews(user: string): Promise<void> {
  await fetchNews(user);
  window.dispatchEvent(new Event(BOOKS_CHANGED));
}

async function fetchNews(user: string): Promise<void> {
  for (;;) {
    const after = (await readOverview())?.last ?? 0;
    const response = await post(
      "/api/books",
      { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ after }) },
      60,
    );
    // This device may not keep the books any more.
    if (response?.status === 410) {
      await alone(forgetBooks);
      return;
    }
    if (!response?.ok) return;
    const { books, lists } = (await response.json()) as { books: Answer; lists: Lists };
    const now = await alone(async () => {
      const device = await readDevice();
      if (!device) return null;
      await keepDevice({ ...device, user, lists, heard: new Date().toISOString() });
      return keepAnswer(books);
    });
    if (!now || now.last >= books.last || books.entries.length === 0) return;
  }
}

export type NewWork =
  Work | { kind: "invoice"; data: Omit<Extract<Work, { kind: "invoice" }>["data"], "number"> };

/**
 * Writes work down. It gets its place in the line, and an invoice its number, before it is
 * kept: a number can be missing after a power cut, but never be used twice (FIN-18).
 */
export async function writeDown(
  work: NewWork,
  save: (table: string, payload: Record<string, unknown>) => Promise<OutboxItem>,
): Promise<string | null> {
  return alone(async () => {
    const device = await readDevice();
    if (!device) throw new Error("This device does not keep the books");
    const seq = device.seq + 1;
    const invoice = device.invoice + (work.kind === "invoice" ? 1 : 0);
    await keepDevice({ ...device, seq, invoice });
    const data = work.kind === "invoice" ? { ...work.data, number: invoice } : work.data;
    await save(WORK_TABLE, { seq, madeAt: new Date().toISOString(), kind: work.kind, data });
    return work.kind === "invoice" ? invoiceName({ series: device.series, number: invoice }) : null;
  });
}

/**
 * Before the next person signs in: the copy goes. What stays is which device this is and the
 * last numbers it gave away, so that no number is ever used twice.
 */
export async function leaveBooks(): Promise<void> {
  await alone(async () => {
    const device = await readDevice();
    await forgetBooks();
    if (!device) return;
    const lists = { money: [], costs: [], customers: [], sales: "", country: "", timezone: "UTC" };
    await keepDevice({ ...device, user: "", lists });
  });
}

/** Work for the books, and not a form of another page. */
export const isWork = (form: FormData) => decodeItem(form).table === WORK_TABLE;

let stuck: { id: string; until: number } | null = null;
/** Sends one piece of work. After one that did not arrive the later ones wait (FIN-38). */
export async function sendWork(form: FormData): Promise<SyncResponse> {
  const item = decodeItem(form);
  if (stuck && stuck.id !== item.id && Date.now() < stuck.until)
    return { status: "error", message: W.before };
  const body = encodeItem({
    ...item,
    payload: { ...item.payload, sentAt: new Date().toISOString() },
  });
  const response = await post("/api/books/work", { body }, 25);
  const result: SyncResponse =
    response?.type === "opaqueredirect"
      ? { status: "error", message: W.signIn }
      : response?.ok
        ? ((await response.json()) as SyncResponse)
        : { status: "error", message: W.cut };
  stuck = result.status === "error" ? { id: item.id, until: Date.now() + 3000 } : null;
  return result;
}
