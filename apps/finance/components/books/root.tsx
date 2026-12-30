"use client";

import { Alert } from "@corex/ui/components/alert";
import { Button } from "@corex/ui/components/button";
import { SkipLink } from "@corex/ui/shell";
import { Wifi } from "lucide-react";
import type * as React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { PhoneMenu } from "@/components/frame/phone-menu";
import { FrameSearch } from "@/components/frame/search";
import { SideMenu } from "@/components/frame/side-menu";
import { Status } from "@/components/frame/status";
import { LogoMark } from "@/components/logo-mark";
import { KnownRates } from "@/components/money/rate-field";
import {
  BOOKS_CHANGED,
  countWaiting,
  keyOf,
  leaveDevice,
  readFile,
  readLists,
  removeOld,
  takeOver,
} from "@/lib/books/device";
import type { Person } from "@/lib/books/line";
import type { Lists } from "@/lib/books/lists";
import { searchBooks } from "@/lib/books/search";
import { type Books, readBooks } from "@/lib/books/shelf";
import { LEFT_COOKIE } from "@/lib/books/worker";
import { roleLabel } from "@/lib/roles";
import { menuFor } from "@/lib/shell";
import { canSwitch, FOLD_COOKIE, type View } from "@/lib/view";
import { words } from "@/words";
import { DeskProvider, useDesk } from "./desk";
import { type DeskPage, isForm, pageAt } from "./pages";
import { Front, SignInLink, Unlock } from "./unlock";

const W = words.device;

type Found =
  | { is: "no-device" }
  | { is: "gone"; days: number | null; waiting: number; tried: boolean }
  | { is: "locked"; user: string; person: Person }
  | { is: "open"; lists: Lists };

async function look(): Promise<Found> {
  const over = await removeOld();
  const file = await readFile();
  if (!file || file.state === "asked") return { is: "no-device" };
  const { work } = await countWaiting();
  // The people before were signed out, and their copy went with them: at most one is left.
  const [user, person] = Object.entries(file.people).find(([, p]) => p.wrap) ?? [];
  if (!user || !person) {
    if (file.state === "closed" && work === 0) return { is: "no-device" };
    const tried = Object.values(file.people).length > 0;
    return { is: "gone", days: over ? file.keepDays : null, waiting: work, tried };
  }
  if (keyOf(user) || (await takeOver(user))) {
    const lists = await readLists(user).catch(() => null);
    if (lists) return { is: "open", lists };
  }
  return { is: "locked", user, person };
}

/**
 * The books without internet (FIN-38, FIN-40). The service worker answers with this page at the
 * address that was asked for, so every link, bookmark and reload keeps working.
 */
export function OfflineRoot() {
  const [found, setFound] = useState<Found>();
  const [at, setAt] = useState<{ url: URL; id: string }>();
  const lookAgain = useCallback(
    () =>
      look().then(setFound, () => {
        setFound({ is: "no-device" });
      }),
    [],
  );
  const moved = useCallback(
    () =>
      setAt((old) => {
        const url = new URL(location.href);
        // Another page of a list or another choice: the page stays, only its figures change.
        const same = old && old.url.pathname === url.pathname && !isForm(url.pathname);
        return { url, id: same ? old.id : crypto.randomUUID() };
      }),
    [],
  );
  useEffect(() => {
    // After the router has taken over the history, so the menu follows too.
    const timer = setTimeout(() => {
      if (location.pathname === "/~offline") history.replaceState(null, "", "/");
      moved();
      void lookAgain();
    }, 0);
    window.addEventListener("popstate", moved);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("popstate", moved);
    };
  }, [lookAgain, moved]);
  // Closed or removed while it was open.
  const open = found?.is === "open";
  useEffect(() => {
    if (!open) return;
    const check = () =>
      void readFile().then((file) => {
        if (file?.state !== "allowed") void lookAgain();
      });
    window.addEventListener(BOOKS_CHANGED, check);
    return () => window.removeEventListener(BOOKS_CHANGED, check);
  }, [lookAgain, open]);
  const go = useCallback(
    (path: string) => {
      const before = location.pathname;
      history.pushState(null, "", path);
      moved();
      if (location.pathname === before && !isForm(before)) return;
      window.scrollTo(0, 0);
      document.getElementById("main")?.focus({ preventScroll: true });
    },
    [moved],
  );

  if (!found || !at) return <div aria-busy="true" className="min-h-dvh bg-surface" />;
  if (found.is === "no-device") return <NoDevice />;
  if (found.is === "gone") return <Gone {...found} />;
  if (found.is === "locked")
    return <Unlock user={found.user} person={found.person} opened={() => void lookAgain()} />;
  return (
    <DeskProvider me={found.lists.me} known inside go={go}>
      <KnownRates rates={found.lists.rates}>
        <Inside {...at} go={go} left={() => void lookAgain()} />
      </KnownRates>
    </DeskProvider>
  );
}

/** Any other browser: only pages that were opened before are there (SPEC.md 10.2). */
function NoDevice() {
  const { offlinePage } = words;
  return (
    <Front title={offlinePage.title}>
      <p>{offlinePage.about}</p>
      <p>
        <a
          href="/"
          className="inline-flex min-h-11 items-center font-semibold text-primary underline"
        >
          {offlinePage.again}
        </a>
      </p>
    </Front>
  );
}

function Gone({ days, waiting, tried }: { days: number | null; waiting: number; tried: boolean }) {
  return (
    <Front title={days !== null || tried ? W.unlock.gone : W.unlock.title}>
      {days !== null ? <p>{W.unlock.old(days)}</p> : null}
      {waiting > 0 ? <Alert tone="warning">{W.unlock.waiting(waiting)}</Alert> : null}
      <p>{days !== null || waiting > 0 ? W.unlock.goneAbout : W.unlock.noWay}</p>
      <p>
        <SignInLink />
      </p>
    </Front>
  );
}

function Inside({
  url,
  id,
  go,
  left,
}: {
  url: URL;
  id: string;
  go: (path: string) => void;
  left: () => void;
}) {
  const desk = useDesk();
  const lists = desk?.lists;
  const page = desk && lists ? pageAt({ url, id, desk, lists }) : null;
  const title = page?.title;
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
  if (!desk || !lists || !page) return <div aria-busy="true" className="min-h-dvh bg-surface" />;
  return (
    <div
      className="contents"
      onClickCapture={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        const anchor = (e.target as Element).closest("a");
        if (!anchor || anchor.origin !== location.origin || anchor.target === "_blank") return;
        if (anchor.pathname === "/login" || anchor.hasAttribute("download")) return;
        if (anchor.hash && anchor.pathname === location.pathname) return;
        // Every page is already here.
        e.preventDefault();
        go(anchor.pathname + anchor.search);
      }}
    >
      <Frame lists={lists} pathname={url.pathname} left={left}>
        <Back page={page} />
        <div key={id}>{page.body}</div>
      </Frame>
    </div>
  );
}

/** The internet is back: the pages of the server come again, but nobody loses what they type. */
function Back({ page }: { page: DeskPage }) {
  const desk = useDesk();
  const link = desk?.link;
  const work = desk?.count.work ?? 0;
  const form = page.form === true;
  const gone = useRef(false);
  // Somebody opens another page in this moment: that comes from the server too, and loading this
  // one again would cancel it.
  useEffect(() => {
    const leave = () => {
      gone.current = true;
      setTimeout(() => (gone.current = false), 10_000);
    };
    addEventListener("beforeunload", leave);
    return () => removeEventListener("beforeunload", leave);
  }, []);
  useEffect(() => {
    if (link !== "ok" || work > 0 || form || gone.current) return;
    if (document.querySelector('[role="dialog"]')) return;
    gone.current = true;
    location.reload();
  }, [form, link, work]);
  if (!link || link === "cut" || link === "asked" || link === "none") return null;
  const L = W.links;
  const text = {
    ok: L.back,
    "signed-out": L.signedOut,
    ended: L.ended,
    refused: L.refused,
    busy: L.busy,
    closed: W.closed.title,
  }[link];
  return (
    <Alert tone="info" className="mb-5 flex w-full flex-wrap items-center gap-3">
      <Wifi className="size-5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 basis-60">{text}</span>
      {link === "ok" ? (
        <Button variant="secondary" onClick={() => location.reload()}>
          {L.goOn}
        </Button>
      ) : link === "signed-out" ? (
        <SignInLink />
      ) : null}
    </Alert>
  );
}

function Frame({
  lists: { me, org },
  pathname,
  left,
  children,
}: {
  lists: Lists;
  pathname: string;
  /** Signed out: the copy is gone. */
  left: () => void;
  children: React.ReactNode;
}) {
  const desk = useDesk();
  const [view, setView] = useState<View>(() => {
    if (!canSwitch(me.roles)) return "staff";
    return me.roles.includes("accountant") ? "accountant" : "owner";
  });
  const [folded, setFolded] = useState(() => document.cookie.includes(`${FOLD_COOKIE}=folded`));
  const search = useCallback(
    async (text: string) => {
      if (!desk?.lists || !desk.raw) return [];
      const { lists, raw, waiting, today, reports } = desk;
      const read = (books: Books | null) => searchBooks(text, lists, today(), books);
      if (!reports) return read(null);
      const found = await readBooks(me.id, { raw, lists, waiting }, read);
      return typeof found === "object" && found ? found.found : read(null);
    },
    [desk, me.id],
  );
  const groups = menuFor(view, me.roles, {}, { sell: me.sell, buy: me.buy, hidden: me.hidden });
  async function leave() {
    const mine = desk?.count.mine ?? 0;
    if (mine > 0 && !window.confirm(W.sign.leave(mine))) return;
    await leaveDevice();
    document.cookie = `${LEFT_COOKIE}=yes; path=/; max-age=31536000; samesite=lax`;
    left();
  }
  const shared = {
    user: { name: me.name, role: roleLabel(me.roles) },
    groups,
    pathname,
    view,
    reads: false,
    onView: setView,
    onSignOut: () => void leave(),
  };
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <SkipLink />
      <div className="flex flex-1 items-stretch">
        <SideMenu
          {...shared}
          org={org}
          above={0}
          folded={folded}
          onFold={() => setFolded(!folded)}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="bg-menu flex items-center justify-between gap-2.5 px-4 py-2 md:gap-5 md:bg-transparent md:px-6 md:pt-4 md:pb-0 lg:px-9">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 md:hidden">
              <LogoMark className="size-[30px] shrink-0" />
              <p className="line-clamp-2 min-w-0 font-display text-[17px] leading-tight font-bold">
                {org.name}
              </p>
            </div>
            <FrameSearch search={search} onOpen={(hit) => desk?.open(hit.href)} />
            <Status />
          </header>
          <main
            id="main"
            tabIndex={-1}
            className="min-w-0 flex-1 px-4 pt-4 pb-28 outline-none md:px-6 md:pt-6 md:pb-10 lg:px-9"
          >
            <div className="mx-auto max-w-[1240px]">{children}</div>
          </main>
        </div>
      </div>
      <PhoneMenu {...shared} />
    </div>
  );
}
