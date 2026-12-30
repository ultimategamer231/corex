// The device: who it is, its key, its line of work, and its talk with the server. Only for the
// browser. The rules without storage are in line.ts, the storage and its lock in store.ts.
import type { z } from "zod";
import type { InvoiceDoc, QuoteDoc } from "@/lib/document";
import { fullName } from "@/lib/invoice-name";
import {
  type Answer,
  COPY_VERSION,
  type Docs,
  EMPTY,
  joinDocs,
  type Month,
  type Overview,
  readAnswer,
} from "./copy";
import {
  type DeviceFile,
  inOrder,
  isOver,
  nextNumber,
  type Person,
  renumber,
  rightTime,
} from "./line";
import type { Lists } from "./lists";
import { KEY_ASK, KEY_GIVE, MARK, PAGE_CACHES } from "./worker";
import {
  lockWithFinger,
  lockWithWord,
  openWithFinger,
  openWithWord,
  TRIES,
  type Way,
  type Word,
  type Wrap,
} from "./opening";
import {
  alone,
  type Bytes,
  bytesOf,
  type Change,
  change,
  getAll,
  getOne,
  keyFrom,
  namesIn,
  seal,
  sealBytes,
  type Sealed,
  toBase64,
  unseal,
  unsealBytes,
} from "./store";
import { addSums, noSums, type Sums } from "./sums";
import type { About, NewWork, Written } from "./translate";
import {
  type BackupFile,
  type ContactAnswer,
  contactAnswer,
  PHOTO_PIECE,
  type photoPiece,
  type SentWork,
  workAnswer,
  type WorkKind,
} from "./work";

const FILE = "device";
export const BOOKS_CHANGED = "corex-books-changed";
export const tell = () => window.dispatchEvent(new Event(BOOKS_CHANGED));

export const readFile = () => getOne<DeviceFile>("plain", FILE);
const fileChange = (file: DeviceFile): Change => ({ box: "plain", name: FILE, value: file });

// The key -------------------------------------------------------------------------------------------

type Held = { user: string; raw: Bytes; key: CryptoKey };
let held: Held | null = null;
export const keyOf = (user: string): CryptoKey | null => (held?.user === user ? held.key : null);
async function hold(user: string, raw: Bytes): Promise<CryptoKey> {
  const key = await keyFrom(raw);
  held = { user, raw, key };
  return key;
}
export function drop() {
  held = null;
}

/** For the next page, and only for the next minute: the worker keeps it in its memory. */
export function handOver() {
  if (held)
    navigator.serviceWorker?.controller?.postMessage({
      type: KEY_GIVE,
      user: held.user,
      raw: held.raw,
    });
}
/** The key that the page before handed over, if there was one a moment ago. */
export async function takeOver(user: string): Promise<boolean> {
  if (keyOf(user)) return true;
  const worker = navigator.serviceWorker?.controller;
  if (!worker) return false;
  const line = new MessageChannel();
  const raw = await new Promise<Bytes | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), 1000);
    line.port1.onmessage = ({ data }: MessageEvent<{ user: string; raw: Bytes } | null>) => {
      clearTimeout(timer);
      resolve(data?.user === user ? data.raw : null);
    };
    worker.postMessage({ type: KEY_ASK }, [line.port2]);
  });
  line.port1.close();
  if (!raw) return false;
  await hold(user, raw);
  return true;
}

/** From now on the copy opens like this. Needs the internet once, for the key. */
export async function setOpening(
  user: string,
  way: Way,
  word: string,
  app: string,
): Promise<boolean> {
  if (held?.user !== user) return false;
  const { raw } = held;
  const file = await readFile();
  const person = file?.people[user];
  if (!person) return false;
  const wrap =
    way === "finger"
      ? await lockWithFinger(raw, person.name, app)
      : await lockWithWord(raw, way, word);
  if (!wrap) return false;
  await changePerson(user, (p) => ({ ...p, wrap, tries: 0 }));
  tell();
  return true;
}
const changePerson = (user: string, next: (person: Person) => Person) =>
  alone(async () => {
    const file = await readFile();
    const person = file?.people[user];
    if (!file || !person) return null;
    const changed = next(person);
    await change([fileChange({ ...file, people: { ...file.people, [user]: changed } })]);
    return changed;
  });

/**
 * Opens the copy without the server. Every try is written down before it is looked at, so
 * closing the window saves nobody a try. After the last one the copy is gone.
 */
export async function openCopy(
  user: string,
  word?: string,
): Promise<"open" | { left: number } | "gone" | "not-now"> {
  const file = await readFile();
  const wrap = file?.people[user]?.wrap;
  if (!file || !wrap) return "gone";
  if (wrap.way === "finger") {
    // The phone counts the wrong fingers itself.
    const raw = await openWithFinger(wrap).catch(() => null);
    if (!raw) return "not-now";
    await hold(user, raw);
    tell();
    return "open";
  }
  const counted = await changePerson(user, (p) => ({ ...p, tries: p.tries + 1 }));
  if (!counted) return "gone";
  const raw = counted.tries > TRIES ? null : await openWithWord(wrap, word ?? "");
  if (raw) {
    await changePerson(user, (p) => ({ ...p, tries: 0 }));
    await hold(user, raw);
    tell();
    return "open";
  }
  if (counted.tries >= TRIES) {
    await forgetCopy();
    tell();
    return "gone";
  }
  return { left: TRIES - counted.tries };
}

// The copy --------------------------------------------------------------------------------------------

const pieceOf = async <T>(user: string, name: string): Promise<T | null> => {
  const key = keyOf(user);
  const place = `${user}:${name}`;
  const sealed = key && (await getOne<Sealed>("pieces", place));
  return sealed ? unseal<T>(key, place, sealed) : null;
};
const pieceChange = async (user: string, name: string, value: unknown): Promise<Change> => {
  const key = keyOf(user);
  if (!key) throw new Error("The copy is locked");
  const place = `${user}:${name}`;
  return { box: "pieces", name: place, value: await seal(key, place, value) };
};

type KeptLists = { mark: string; at: number; lists: Lists };
export const readLists = async (user: string): Promise<Lists | null> =>
  (await pieceOf<KeptLists>(user, "lists"))?.lists ?? null;
/** What the copy of the books holds; null before there is one, or when it is of an older kind. */
export async function readOverview(user: string): Promise<Overview | null> {
  const book = await pieceOf<Overview>(user, "overview");
  return book?.version === COPY_VERSION ? book : null;
}
export const readMonth = async (user: string, month: string) =>
  (await pieceOf<Month>(user, `month:${month}`)) ?? [];
export const readSums = async (user: string, month: string) =>
  (await pieceOf<Sums>(user, `sums:${month}`)) ?? noSums();
export const readDocs = async (user: string, month: string) =>
  (await pieceOf<Docs>(user, `docs:${month}`)) ?? {};

/** Removes the copy of everybody and how it opened. Work that was not sent stays, locked. */
export async function forgetCopy(only?: (user: string) => boolean): Promise<void> {
  await alone(async () => {
    const file = await readFile();
    const names = (await namesIn("pieces")).filter((n) => !only || only(n.slice(0, 36)));
    const people = file && {
      ...file,
      people: Object.fromEntries(
        Object.entries(file.people).map(([id, p]) => {
          const { wrap: _wrap, ...rest } = p;
          return [id, !only || only(id) ? { ...rest, tries: 0 } : p];
        }),
      ),
    };
    await change([
      ...names.map((name): Change => ({ box: "pieces", name, remove: true })),
      ...(people ? [fileChange(people)] : []),
    ]);
  });
  if (held && (!only || only(held.user))) drop();
}

/** Signing out: the copy goes, and what still waits stays locked for the same person. */
export async function leaveDevice(): Promise<void> {
  left = true;
  await forgetCopy();
}
/** An answer that arrives while somebody signs out must not bring the copy back. */
let left = false;

/** The copy is too old: the device was not connected for as long as the client allows. */
export async function removeOld(): Promise<boolean> {
  const file = await readFile();
  if (!file) return false;
  if (!isOver(file, Date.now())) {
    // The time goes on, so a clock that is put back later gives nobody more days.
    const newest = rightTime(file, Date.now());
    if (newest - file.newest > 60_000)
      await alone(async () => {
        const now = await readFile();
        if (now) await change([fileChange({ ...now, newest: Math.max(now.newest, newest) })]);
      });
    return false;
  }
  if ((await namesIn("pieces")).length === 0 && !Object.values(file.people).some((p) => p.wrap))
    return true;
  await forgetCopy();
  return true;
}

// Work ------------------------------------------------------------------------------------------------

type KeptWork = Omit<SentWork, "data"> & { user: string; photos: number; sealed: Sealed };
type Inside = { data: Record<string, unknown>; about: About; doc?: InvoiceDoc | QuoteDoc };
type KeptPhoto = z.infer<typeof photoPiece> & { user: string; sealed: Sealed };
/** A piece of work as its person sees it. */
export type Waiting = Omit<KeptWork, "sealed"> & Inside & { happened: number };

const openWork = async (key: CryptoKey, w: KeptWork): Promise<Waiting> => {
  const { sealed, ...rest } = w;
  const inside = await unseal<Inside>(key, `work:${w.id}`, sealed);
  return { ...rest, ...inside, happened: Date.parse(w.madeAt) + w.clockOff };
};
const lineOf = async (user: string) =>
  inOrder((await getAll<KeptWork>("work")).filter((w) => w.user === user));
export async function readWaiting(user: string): Promise<Waiting[]> {
  const key = keyOf(user);
  if (!key) return [];
  return Promise.all((await lineOf(user)).map((w) => openWork(key, w)));
}
/** What waits of everybody who worked here: numbers and times only, also when it is locked. */
export async function countWaiting() {
  const [work, photos] = await Promise.all([getAll<KeptWork>("work"), getAll<KeptPhoto>("photos")]);
  const people = new Map<string, { count: number; oldest: string }>();
  for (const { user, madeAt, clockOff } of work) {
    const at = new Date(Date.parse(madeAt) + clockOff).toISOString();
    const now = people.get(user);
    people.set(user, {
      count: (now?.count ?? 0) + 1,
      oldest: now && now.oldest < at ? now.oldest : at,
    });
  }
  return { people, work: work.length, photos: new Set(photos.map((p) => p.photo)).size };
}

/**
 * Writes work down. Its place in the line, an invoice's number, the photos and the work itself
 * are kept in one step or not at all: a number is never used twice and never lost (FIN-18).
 */
export async function writeDown(user: string, { work, photos }: Written): Promise<Waiting | null> {
  const key = keyOf(user);
  if (!key) throw new Error("The copy is locked");
  const pictures = await Promise.all(
    photos.map(async (photo) => ({
      type: photo.type as KeptPhoto["type"],
      bytes: new Uint8Array(await photo.arrayBuffer()),
    })),
  );
  const last = await alone(async () => {
    let file = await readFile();
    const person = file?.people[user];
    if (!file || !person || file.state !== "allowed")
      throw new Error("This device does not keep the books");
    const line = await lineOf(user);
    const changes: Change[] = [];
    let main: Waiting | null = null;
    let { seq } = person;
    for (const w of work) {
      // The same form once more, for example from a second window: it is here already.
      const known = line.find((k) => k.id === w.id);
      if (known) {
        main = await openWork(key, known);
        continue;
      }
      seq += 1;
      const numbered = withNumber(w, file);
      file = numbered.file;
      const { data, about, doc } = numbered.work;
      const mine = w === work.at(-1) ? pictures : [];
      const kept: KeptWork = {
        id: w.id,
        user,
        seq,
        kind: w.kind,
        madeAt: new Date().toISOString(),
        clockOff: Math.round(file.offset),
        photos: mine.length,
        sealed: await seal(key, `work:${w.id}`, { data, about, doc } satisfies Inside),
      };
      changes.push({ box: "work", name: w.id, value: kept });
      for (const picture of mine)
        changes.push(...(await photoChanges(key, user, w.id, picture.type, picture.bytes)));
      main = await openWork(key, kept);
    }
    if (changes.length === 0) return main;
    file = {
      ...file,
      newest: rightTime(file, Date.now()),
      people: { ...file.people, [user]: { ...person, seq } },
    };
    await change([...changes, fileChange(file)]);
    return main;
  });
  tell();
  return last;
}

function withNumber(work: NewWork, file: DeviceFile): { work: NewWork; file: DeviceFile } {
  if (work.kind !== "invoice" || !work.about.finish) return { work, file };
  const next = nextNumber(file);
  const doc = work.doc as InvoiceDoc | undefined;
  // Another device holds the one series: this invoice gets its number when it is sent.
  if (!next) return { work: { ...work, doc: doc && { ...doc, status: "draft" } }, file };
  const prefix = doc?.paper.look.invoice_prefix ?? "";
  const name = fullName(`${prefix}${next.series ? `${next.series}-` : ""}`, next.number);
  return {
    work: { ...work, data: { ...work.data, ...next }, doc: doc && { ...doc, number: name } },
    file: next.series ? { ...file, invoice: next.number } : { ...file, single: next.number },
  };
}

async function photoChanges(
  key: CryptoKey,
  user: string,
  work: string,
  type: KeptPhoto["type"],
  bytes: Bytes,
): Promise<Change[]> {
  const photo = crypto.randomUUID();
  const parts = Math.max(1, Math.ceil(bytes.length / PHOTO_PIECE));
  return Promise.all(
    Array.from({ length: parts }, async (_, i): Promise<Change> => {
      const part = i + 1;
      const name = `${photo}:${part}`;
      const sealed = await sealBytes(
        key,
        `photo:${name}`,
        bytes.slice(i * PHOTO_PIECE, part * PHOTO_PIECE),
      );
      const value: KeptPhoto = { photo, work, user, type, part, parts, sealed };
      return { box: "photos", name, value };
    }),
  );
}

// Talking with the server --------------------------------------------------------------------------------

/**
 * ok: heard from the server. cut: no answer. signed-out: sign in again. closed: the device may
 * not keep the books any more. none: this browser is no device. asked: the Owner has not
 * answered yet. ended: the subscription is over. refused: this person has no access.
 */
export type Link =
  "ok" | "cut" | "signed-out" | "closed" | "none" | "asked" | "ended" | "refused" | "busy";

async function post(path: string, body: unknown, seconds: number) {
  const response = await fetch(path, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(seconds * 1000),
    body: JSON.stringify(body),
  }).catch(() => null);
  const link: Link =
    response?.type === "opaqueredirect"
      ? "signed-out"
      : ((
          {
            200: "ok",
            401: "signed-out",
            403: "refused",
            404: "none",
            409: "ended",
            410: "closed",
            429: "busy",
          } as const
        )[response?.status ?? 0] ?? "cut");
  return {
    link,
    body: link === "ok" ? ((await response?.json().catch(() => null)) as unknown) : null,
  };
}

/** Keeps in mind that this browser asked, so its first answer is not taken for a lost storage. */
export const rememberAsking = (id: string, name: string) =>
  alone(() =>
    change([
      fileChange({
        id,
        name,
        state: "asked",
        series: "",
        numbers: "device",
        holds: false,
        invoice: 0,
        single: null,
        keepDays: 14,
        offset: 0,
        newest: Date.now(),
        heard: Date.now(),
        people: {},
      }),
    ]),
  );

const LISTS_EVERY = 5 * 60_000;

type Me = { id: string; name: string; reports: boolean };

/** Tells the server that this device is there, and takes what it says. */
export async function contact(me: Me): Promise<Link> {
  // Not under the lock of the storage: a slow line must not keep anybody from writing.
  const link = await navigator.locks.request("corex-books-contact", () => speak(me));
  if (link === "closed") await closeHere();
  // Somebody who lost their access keeps no copy. What they wrote was sent before (OFF-03).
  if (link === "refused") await forgetCopy((user) => user === me.id);
  tell();
  return link;
}

async function speak(me: Me): Promise<Link> {
  const file = await alone(async () => {
    const now = await readFile();
    if (now?.holds !== true || now.single === null) return now;
    // From here on the server may give numbers of the one series itself. Until its answer is
    // here, this device gives none: better a draft than the same number twice.
    const asking = { ...now, single: null };
    await change([fileChange(asking), { box: "plain", name: "single", value: now.single }]);
    return asking;
  });
  const single = file?.holds ? await getOne<number>("plain", "single") : null;
  const [{ people }, old] = await Promise.all([
    countWaiting(),
    keyOf(me.id) ? pieceOf<KeptLists>(me.id, "lists") : null,
  ]);
  const asked = Date.now();
  const { link, body } = await post(
    "/api/books/contact",
    {
      opensWith: file?.people[me.id]?.wrap?.way ?? null,
      // A device that asked has a file; one that was allowed and has none lost its storage.
      lost: !file,
      waiting: Object.fromEntries(people),
      single,
      lists: old && asked - old.at < LISTS_EVERY ? null : (old?.mark ?? ""),
    },
    60,
  );
  if (link === "none" || link === "closed") {
    if (!file) return "none";
    await markClosed();
    return "closed";
  }
  if (link !== "ok") return link;
  const heard: ContactAnswer = contactAnswer.parse(body);
  if (heard.state === "asked") return "asked";
  await alone(() => takeAnswer(heard, me, (asked + Date.now()) / 2, single));
  return "ok";
}
const markClosed = () =>
  alone(async () => {
    const file = await readFile();
    if (file && file.state !== "closed") await change([fileChange({ ...file, state: "closed" })]);
  });

async function takeAnswer(
  heard: Extract<ContactAnswer, { state: "allowed" }>,
  me: Me,
  clock: number,
  single: number | null,
) {
  if (left) return;
  const file = await readFile();
  const now = Date.parse(heard.now);
  const same = file?.id === heard.id ? file : null;
  const mine = same?.people[me.id];
  const unsent = await lineOf(me.id);
  const next: DeviceFile = {
    id: heard.id,
    name: heard.name,
    state: "allowed",
    series: heard.series,
    numbers: heard.numbers,
    holds: heard.holds,
    invoice: Math.max(heard.invoice, same?.invoice ?? 0),
    // No number: the server saw that this device gave some it does not have yet, and gave none.
    single: heard.holds ? (heard.single ?? single) : null,
    keepDays: heard.keep_days,
    offset: now - clock,
    // The server is right, also about a clock that was once far in the future.
    newest: now,
    heard: now,
    people: {
      ...same?.people,
      [me.id]: {
        name: me.name,
        reports: me.reports,
        tries: 0,
        seq: unsent.length > 0 ? Math.max(mine?.seq ?? 0, unsent.at(-1)?.seq ?? 0) : heard.seq,
        // Somebody whose rights grew needs the longer word from now on.
        ...(mine?.wrap && !(me.reports && mine.wrap.way === "pin") ? { wrap: mine.wrap } : {}),
      },
    },
  };
  // Of the people before, only what they did not send stays, and it stays locked.
  const others = (await namesIn("pieces")).filter((n) => !n.startsWith(me.id));
  for (const [id, person] of Object.entries(next.people))
    if (id !== me.id) {
      const { wrap: _wrap, ...rest } = person;
      next.people[id] = rest;
    }
  await hold(me.id, bytesOf(heard.key));
  const changes: Change[] = [
    fileChange(next),
    ...others.map((name): Change => ({ box: "pieces", name, remove: true })),
  ];
  changes.push({ box: "plain", name: "single", remove: true });
  if (heard.lists)
    changes.push(
      await pieceChange(me.id, "lists", {
        mark: heard.listsMark ?? "",
        at: Date.now(),
        lists: heard.lists as Lists,
      } satisfies KeptLists),
    );
  else if (heard.listsMark) {
    const old = await pieceOf<KeptLists>(me.id, "lists");
    if (old) changes.push(await pieceChange(me.id, "lists", { ...old, at: Date.now() }));
  }
  await change(changes);
  if (await caches.has(MARK)) return;
  await caches.open(MARK);
  // Pages that were kept before hold figures that nothing locks.
  await Promise.all(PAGE_CACHES.map((name) => caches.delete(name)));
}

/** A device that was closed clears itself. What was not sent can still go into a backup file. */
async function closeHere() {
  await forgetCopy();
  await caches.delete(MARK);
}
/** After the backup file is safe, or when nothing waits: this browser is like any other again. */
export async function forgetDevice(): Promise<void> {
  await alone(async () => {
    const names = await Promise.all(
      (["plain", "pieces", "work", "photos"] as const).map(async (box) =>
        (await namesIn(box)).map((name): Change => ({ box, name, remove: true })),
      ),
    );
    await change(names.flat());
  });
  drop();
  await caches.delete(MARK);
  tell();
}

/** What is new in the books, for people who read reports. */
export async function getNews(user: string): Promise<Link> {
  for (;;) {
    const after = (await readOverview(user))?.last ?? 0;
    const { link, body } = await post("/api/books", { after }, 60);
    if (link !== "ok") return link;
    const books = body as Answer;
    const more = await alone(async () => {
      const old = await readOverview(user);
      // Another window was faster.
      if ((old?.last ?? 0) !== after) return true;
      if (books.entries.length === 0 && old && old.of <= old.last) return false;
      const { overview, months, sums, docs } = readAnswer(old ?? EMPTY, books);
      // What an older kind of copy left behind does not count any more.
      const stale = old
        ? []
        : (await namesIn("pieces")).filter(
            (n) => n.startsWith(`${user}:`) && n !== `${user}:lists`,
          );
      await change([
        ...stale.map((name): Change => ({ box: "pieces", name, remove: true })),
        await pieceChange(user, "overview", overview),
        ...(await Promise.all([
          ...[...months].map(async ([month, entries]) =>
            pieceChange(user, `month:${month}`, [
              ...(old ? await readMonth(user, month) : []),
              ...entries,
            ]),
          ),
          ...[...sums].map(async ([month, sum]) => {
            const all = old ? await readSums(user, month) : noSums();
            addSums(all, sum);
            return pieceChange(user, `sums:${month}`, all);
          }),
          ...[...docs].map(async ([month, some]) =>
            pieceChange(
              user,
              `docs:${month}`,
              joinDocs(old ? await readDocs(user, month) : {}, some),
            ),
          ),
        ])),
      ]);
      return overview.last < books.last && books.entries.length > 0;
    });
    // The page about this device shows how far it is.
    tell();
    if (!more) return "ok";
  }
}

export type Sent = { link: Link; sent: number; attention: number };

/**
 * Sends what waits, strictly in order and from one window at a time. What the server has, it
 * recognizes, so a cut line costs nothing (FIN-38).
 */
export async function sendAll(user: string): Promise<Sent> {
  const result: Sent = { link: "ok", sent: 0, attention: 0 };
  const key = keyOf(user);
  if (!key) return result;
  await navigator.locks.request("corex-books-send", { ifAvailable: true }, async (lock) => {
    if (!lock) return;
    for (;;) {
      const [first] = await lineOf(user);
      if (!first) break;
      const { data, seq, id, kind, madeAt, clockOff } = await openWork(key, first);
      const { link, body } = await post(
        "/api/books/work",
        { work: { id, seq, kind, data, madeAt, clockOff }, sentAt: new Date().toISOString() },
        30,
      );
      result.link = link;
      if (link !== "ok") break;
      const said = workAnswer.parse(body);
      if (said.state === "gap") {
        // The server never saw a place that this device gave: the line closes up again.
        if (!said.expected || said.expected === seq) break;
        await closeGap(user, said.expected);
        continue;
      }
      await change([{ box: "work", name: id, remove: true }]);
      result.sent += 1;
      if (said.state === "waiting") result.attention += 1;
      tell();
    }
    if (result.link === "ok") result.link = await sendPhotos(user, key);
  });
  if (result.link === "closed") {
    await markClosed();
    await closeHere();
  }
  if (result.sent > 0 || result.link === "closed") tell();
  return result;
}

const closeGap = (user: string, expected: number) =>
  alone(async () => {
    const file = await readFile();
    const person = file?.people[user];
    if (!file || !person) return;
    const line = renumber(await lineOf(user), expected);
    const seq = line.at(-1)?.seq ?? expected - 1;
    await change([
      ...line.map((w): Change => ({ box: "work", name: w.id, value: w })),
      fileChange({ ...file, people: { ...file.people, [user]: { ...person, seq } } }),
    ]);
  });

async function sendPhotos(user: string, key: CryptoKey): Promise<Link> {
  const pieces = (await getAll<KeptPhoto>("photos")).filter((p) => p.user === user);
  for (const photo of new Set(pieces.map((p) => p.photo))) {
    const parts = pieces.filter((p) => p.photo === photo);
    for (const { sealed, user: _user, ...piece } of parts.sort((a, b) => a.part - b.part)) {
      const name = `${piece.photo}:${piece.part}`;
      const bytes = await unsealBytes(key, `photo:${name}`, sealed);
      const { link, body } = await post(
        "/api/books/photo",
        { ...piece, data: toBase64(bytes) },
        60,
      );
      if (link !== "ok") return link;
      const { state } = body as { state: "kept" | "done" | "early" };
      if (state === "early") break;
      if (state === "done") {
        await change(
          parts.map((p): Change => ({ box: "photos", name: `${p.photo}:${p.part}`, remove: true })),
        );
        tell();
        break;
      }
    }
  }
  return "ok";
}

/** Everything that was not sent, of everybody who worked here, locked as it is. */
export async function backup(): Promise<Blob | null> {
  const [file, work, photos] = await Promise.all([
    readFile(),
    getAll<KeptWork>("work"),
    getAll<KeptPhoto>("photos"),
  ]);
  if (!file || (work.length === 0 && photos.length === 0)) return null;
  const locked = ({ iv, data }: Sealed) => ({ iv: toBase64(iv), data: toBase64(data) });
  const content: BackupFile = {
    app: "corex-finance",
    version: 1,
    device: file.id,
    name: file.name,
    made: new Date().toISOString(),
    work: inOrder(work).map(({ sealed, photos: _photos, ...w }) => ({ ...w, ...locked(sealed) })),
    photos: photos.map(({ sealed, ...p }) => ({ ...p, ...locked(sealed) })),
  };
  return new Blob([JSON.stringify(content)], { type: "application/json" });
}
export type { Wrap, Word, WorkKind };
