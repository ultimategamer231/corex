"use client";

import type * as React from "react";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormState } from "@corex/product/form-state";
import {
  BOOKS_CHANGED,
  contact,
  countWaiting,
  getNews,
  handOver,
  keyOf,
  type Link,
  readFile,
  readLists,
  readOverview,
  readWaiting,
  removeOld,
  sendAll,
  takeOver,
  type Waiting,
  writeDown,
} from "@/lib/books/device";
import { shareOf } from "@/lib/books/copy";
import { dayIn, type DeviceFile, rightTime, silence } from "@/lib/books/line";
import type { ListContact, Lists } from "@/lib/books/lists";
import { writtenIn } from "@/lib/books/translate";
import type { WorkKind } from "@/lib/books/work";
import { hasAnyRole, MANAGER } from "@/lib/roles";
import { words } from "@/words";

const W = words.device;

export type Desk = {
  me: DeskMe;
  /** This person reads reports, so their copy holds the books. */
  reports: boolean;
  /** Undefined until the storage of this browser was read; null for any other browser. */
  file: DeviceFile | null | undefined;
  /** The copy is open: work can be written down here. */
  lists: Lists | null;
  /** The lists as the server sent them, without what waits here. */
  raw: Lists | null;
  waiting: Waiting[];
  /** How much of the books is here, in percent; null for somebody without reports. */
  share: number | null;
  /** What waits of everybody who worked here, also while it is locked. */
  count: { work: number; photos: number; mine: number };
  link: Link | null;
  busy: boolean;
  /** Entries that arrived and wait for the office, since this page was opened. */
  attention: number;
  quiet: "fine" | "warn" | "file";
  /** The desk without internet, and not a page of the server. */
  inside: boolean;
  /** The day in the business. */
  today: () => string;
  refresh: () => Promise<void>;
  /** Sends what waits, then hears what is new. */
  talk: () => Promise<Link | null>;
  /** True: this form is kept on the device now. */
  keeps: () => boolean;
  take: (kind: WorkKind, form: FormData) => Promise<FormState>;
  open: (path: string) => void;
};
const Context = createContext<Desk | null>(null);
/** Null outside the frame: on the sign-in page, for example. */
export const useDesk = () => use(Context);

export type DeskMe = { id: string; name: string; roles: readonly string[] };

const NOTHING = {
  file: undefined,
  lists: null,
  share: null,
  waiting: [],
  work: 0,
  photos: 0,
  mine: 0,
};
type Read = {
  file: DeviceFile | null | undefined;
  lists: Lists | null;
  share: number | null;
  waiting: Waiting[];
  work: number;
  photos: number;
  mine: number;
};
async function readAll(user: string): Promise<Read> {
  const file = await readFile().catch(() => null);
  if (!file) return { ...NOTHING, file: null };
  const [lists, book, waiting, { people, work, photos }] = await Promise.all([
    readLists(user).catch(() => null),
    readOverview(user).catch(() => null),
    readWaiting(user),
    countWaiting(),
  ]);
  return {
    file,
    lists,
    share: book && shareOf(book),
    waiting,
    work,
    photos,
    mine: people.get(user)?.count ?? 0,
  };
}

/**
 * What this device can do without internet, for every page. With internet the forms go to the
 * server as always; without it they are kept here and sent later, in order (FIN-38).
 */
export function DeskProvider({
  me,
  known,
  inside = false,
  go,
  onSent,
  children,
}: {
  me: DeskMe;
  /** This browser may be a device: only then it asks the server. */
  known: boolean;
  inside?: boolean;
  /** Opens a page of the desk without the server. */
  go?: (path: string) => void;
  onSent?: () => void;
  children: React.ReactNode;
}) {
  const { id: user, name } = me;
  const reports = hasAnyRole(me.roles, MANAGER);
  const [data, setData] = useState<Read>(NOTHING);
  const [link, setLink] = useState<Link | null>(null);
  const [busy, setBusy] = useState(false);
  const [attention, setAttention] = useState(0);
  const [quiet, setQuiet] = useState<Desk["quiet"]>("fine");

  const refresh = useCallback(async () => {
    const next = await readAll(user);
    setData(next);
    setQuiet(next.file ? silence(next.file, Date.now()) : "fine");
  }, [user]);

  const running = useRef<Promise<Link | null> | null>(null);
  const sent = useRef(onSent);
  useEffect(() => {
    sent.current = onSent;
  });
  const cycle = useCallback(async (): Promise<Link | null> => {
    const file = await readFile().catch(() => undefined);
    // Without a storage that works this browser cannot be a device.
    if (file === undefined || (!file && !known)) return null;
    if (file?.state === "closed") return "closed";
    let arrived = 0;
    // First what waits: then the lists that come back know about it already.
    if (keyOf(user)) {
      const first = await sendAll(user);
      arrived += first.sent;
      setAttention((n) => n + first.attention);
      if (first.link !== "ok" && first.link !== "refused") return first.link;
    }
    const heard = await contact({ id: user, name, reports });
    if (heard === "ok") {
      // Before this contact the key may not have been there.
      const rest = await sendAll(user);
      arrived += rest.sent;
      setAttention((n) => n + rest.attention);
      if (reports) await getNews(user);
    }
    if (arrived > 0) sent.current?.();
    return heard;
  }, [known, name, reports, user]);
  const talk = useCallback(() => {
    running.current ??= (async () => {
      setBusy(true);
      try {
        const now = await cycle();
        setLink(now);
        return now;
      } catch {
        setLink("cut");
        return "cut" as const;
      } finally {
        running.current = null;
        setBusy(false);
        await refresh();
      }
    })();
    return running.current;
  }, [cycle, refresh]);

  useEffect(() => {
    const run = () => {
      if (navigator.onLine) void talk();
    };
    const read = () => void refresh();
    void removeOld()
      .catch(() => false)
      .then(() => takeOver(user))
      .catch(() => false)
      .then(() => refresh())
      .then(run);
    // The key goes to the next page when this one is left.
    window.addEventListener("pagehide", handOver);
    window.addEventListener("online", run);
    window.addEventListener("focus", read);
    window.addEventListener(BOOKS_CHANGED, read);
    const timer = setInterval(run, inside ? 15_000 : 60_000);
    return () => {
      window.removeEventListener("pagehide", handOver);
      window.removeEventListener("online", run);
      window.removeEventListener("focus", read);
      window.removeEventListener(BOOKS_CHANGED, read);
      clearInterval(timer);
    };
  }, [inside, refresh, talk, user]);

  const { file, work, photos, mine, share, waiting } = data;
  const lists = useMemo(
    () => (data.lists ? withWaiting(data.lists, waiting) : null),
    [data.lists, waiting],
  );
  const value = useMemo<Desk>(() => {
    const today = () =>
      file && lists
        ? dayIn(lists.timezone, rightTime(file, Date.now()))
        : new Date().toISOString().slice(0, 10);
    return {
      me,
      reports,
      file,
      lists,
      raw: data.lists,
      waiting,
      share,
      count: { work, photos, mine },
      link,
      busy,
      attention,
      quiet,
      inside,
      today,
      refresh,
      talk,
      keeps: () => lists !== null && file?.state === "allowed" && (inside || !navigator.onLine),
      async take(kind, form) {
        if (!lists) return { status: "error", message: W.errors.locked };
        // A draft that is in the books already changes there, with everybody else's changes.
        if (form.get("revision")) return { status: "error", message: W.errors.old };
        const written = writtenIn(kind, form, lists, today());
        if ("status" in written) return written;
        try {
          const kept = await writeDown(user, written);
          if (kept) open(`/device?saved=${kept.kind}.${kept.id}`);
          return { status: "success", message: words.money.savedOnDevice };
        } catch {
          return { status: "error", message: W.errors.storage };
        }
      },
      open,
    };
    function open(path: string) {
      if (go) go(path);
      // The worker answers with the desk. Without one there is no page to go to.
      else if (navigator.serviceWorker?.controller) location.assign(path);
    }
  }, [
    attention,
    busy,
    data.lists,
    file,
    go,
    inside,
    link,
    lists,
    me,
    mine,
    photos,
    quiet,
    reports,
    refresh,
    share,
    talk,
    user,
    waiting,
    work,
  ]);
  return <Context value={value}>{children}</Context>;
}

/** The lists as they are with the work of this device that has not arrived yet. */
export function withWaiting(lists: Lists, waiting: readonly Waiting[]): Lists {
  if (waiting.length === 0) return lists;
  const moved = new Map<string, number>();
  const paid = new Map<string, number>();
  const contacts: ListContact[] = [];
  const open: NonNullable<Lists["selling"]>["open"] = [];
  for (const w of waiting) {
    const { place, moves = 0 } = w.about;
    if (place) moved.set(place, (moved.get(place) ?? 0) + moves);
    if (w.kind === "contact")
      contacts.push({
        phone: null,
        email: null,
        address: null,
        tax_number: null,
        ...(w.data as Pick<ListContact, "name" | "type">),
        id: w.id,
      });
    if (w.kind === "payment")
      for (const use of w.data.uses as { invoice: string; amount: number }[])
        paid.set(use.invoice, (paid.get(use.invoice) ?? 0) + use.amount);
    if (w.kind === "invoice" && w.about.finish && w.doc?.kind === "invoice" && w.doc.number)
      open.push({
        id: w.id,
        contact: w.doc.contact,
        name: w.doc.number,
        currency: w.doc.currency,
        open: w.doc.total,
        due: w.doc.due ?? "",
      });
  }
  const known = new Set(lists.contacts.map((c) => c.id));
  const { selling } = lists;
  return {
    ...lists,
    contacts: [...lists.contacts, ...contacts.filter((c) => !known.has(c.id))].sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
    boxes: lists.boxes.map((b) => ({ ...b, books: b.books + (moved.get(b.id) ?? 0) })),
    selling: selling && {
      ...selling,
      open: [...selling.open, ...open.filter((o) => !selling.open.some((s) => s.id === o.id))]
        .map((o) => ({ ...o, open: o.open - (paid.get(o.id) ?? 0) }))
        .filter((o) => o.open > 0),
    },
  };
}
