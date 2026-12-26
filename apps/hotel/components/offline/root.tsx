"use client";

import { OfflineProvider, useOffline } from "@corex/core/offline/react";
import { CorexMark } from "@corex/ui/brand";
import { Alert } from "@corex/ui/components/alert";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { AppShell } from "@corex/ui/shell";
import { RefreshCw, Wifi } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { clockTime } from "@/lib/board";
import { type Answer, APP, heardAt, readFile, sendWork, talk, workOf } from "@/lib/offline/device";
import { usable } from "@/lib/offline/state";
import type { DeviceFile, Work } from "@/lib/offline/types";
import { roleLabel } from "@/lib/roles";
import { navFor } from "@/lib/shell";
import { CutBanner } from "./banner";
import { OfflineDeskProvider, useOfflineDevice } from "./context";
import { NeedsInternet } from "./parts";
import {
  OfflineBills,
  OfflineBoard,
  OfflineCalendar,
  OfflineRoom,
  OfflineStay,
  OfflineToday,
} from "./look-pages";
import { OfflineCheckIn, OfflineNewBooking, OfflineWalkIn } from "./arrive-pages";
import { OfflineCheckOut, OfflineCount, OfflinePay, OfflineReceipt } from "./money-pages";
import { OfflineNewOrder, OfflineOrder, OfflineOrders } from "./bar-pages";
import { OfflineClean, OfflineFound, OfflineRepairs } from "./house-pages";

type Loaded = { file: DeviceFile; work: Work[]; now: Date };
/** `null`: nothing on this device to work with. `undefined`: not looked yet. */
type Load = Loaded | null | undefined;

async function load(): Promise<Load> {
  const file = await readFile().catch(() => null);
  if (!file) return null;
  const now = new Date(Date.now() + file.offset);
  return usable(file.copy, now) ? { file, work: await workOf(file), now } : null;
}

/**
 * The hotel without internet (HOT-12, HOT-21). The service worker answers with this page at the
 * address that was asked for, so every link, bookmark and reload keeps working.
 */
export function OfflineRoot() {
  const [data, setData] = useState<Load>(undefined);
  const [url, setUrl] = useState<URL | null>(null);

  const reload = useCallback(async () => setData(await load()), []);
  useEffect(() => {
    // After the router has taken over the history, so the menu follows too.
    const timer = setTimeout(() => {
      let path = location.pathname + location.search;
      if (location.pathname === "/~offline") path = location.hash.slice(1) || "/";
      if (!path.startsWith("/") || path.startsWith("//")) path = "/";
      history.replaceState(null, "", path === "/" ? "/rooms" : path);
      setUrl(new URL(location.href));
      void reload();
    }, 0);
    // Time goes on, and another window may have written something.
    const clock = setInterval(() => void reload(), 20_000);
    const moved = () => setUrl(new URL(location.href));
    window.addEventListener("popstate", moved);
    const seen = () => void reload();
    window.addEventListener("focus", seen);
    return () => {
      clearTimeout(timer);
      clearInterval(clock);
      window.removeEventListener("popstate", moved);
      window.removeEventListener("focus", seen);
    };
  }, [reload]);

  const go = useCallback((path: string) => {
    history.pushState(null, "", path);
    setUrl(new URL(location.href));
    window.scrollTo(0, 0);
    document.getElementById("main")?.focus({ preventScroll: true });
  }, []);

  if (data === undefined || !url) return <div aria-busy="true" className="min-h-dvh bg-surface" />;
  if (data === null) return <Nothing />;
  return (
    <OfflineProvider
      app={APP}
      userId={data.file.me.id}
      send={sendWork}
      onSynced={() => void reload()}
    >
      <OfflineDeskProvider {...data} reload={reload} go={go}>
        <Desk url={url} />
      </OfflineDeskProvider>
    </OfflineProvider>
  );
}

const SAVED: Record<string, string> = {
  out: "Checked out. The room is on the list to clean.",
  count: "The count is kept. The Manager sees it when the internet is back.",
  order: "Kept. The bill stays open.",
  booking: "Written down. It is confirmed when the internet is back and a room is free.",
};
const TITLES = { desk: "Front desk", house: "Rooms to clean", bar: "Restaurant" };
/** Pages where somebody may be typing: they are never taken away. */
const FORM = /^\/(walk-in|close|check-in|check-out|bookings\/new|bills\/[^/]+\/pay|orders\/.)/;

function Desk({ url }: { url: URL }) {
  const { file, desk, go, reload } = useOfflineDevice();
  const { items, syncNow } = useOffline();
  const [link, setLink] = useState<Answer>("cut");
  const [asking, setAsking] = useState(false);
  const busy = useRef(false);
  const unsent = useRef(items.length);
  useEffect(() => {
    unsent.current = items.length;
  }, [items]);
  const { me, copy } = file;
  const { pathname, searchParams } = url;

  const online = useCallback(() => {
    // Numbers made here mean something only here; the booking has the same one everywhere.
    const [page, id = ""] = pathname.split("/").filter(Boolean);
    // Without internet every address works; with it the room board is for the front desk.
    let to = !desk && page === "rooms" ? "/" : pathname + url.search;
    if (desk && ["check-out", "bills", "receipt"].includes(page ?? "") && id) {
      const booking =
        desk.stays.find((s) => s.id === id)?.booking ??
        [...desk.bills.values()].find(
          (b) => b.id === id || b.payments.some((p) => p.receipt === id),
        )?.booking;
      to = booking ? `/bookings/${booking}` : "/rooms";
    }
    location.replace(to);
  }, [desk, pathname, url.search]);

  const attempt = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setAsking(true);
    try {
      let answer = await talk(me);
      if (answer === "ok") {
        await syncNow();
        // Once more: now nothing waits, and the copy holds what was sent.
        answer = await talk(me);
      }
      setLink(answer);
      await reload();
      // With work that did not arrive, the pages from the server would show less than is true.
      if (
        answer === "ok" &&
        unsent.current === 0 &&
        !FORM.test(location.pathname) &&
        !document.querySelector('[role="dialog"]')
      )
        online();
    } catch {
      setLink("cut");
    } finally {
      busy.current = false;
      setAsking(false);
    }
  }, [me, online, reload, syncNow]);

  const latest = useRef(attempt);
  useEffect(() => {
    latest.current = attempt;
  }, [attempt]);
  useEffect(() => {
    const run = () => {
      if (navigator.onLine) void latest.current();
    };
    run();
    const timer = setInterval(run, 15_000);
    window.addEventListener("online", run);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", run);
    };
  }, []);

  const title = `${TITLES[copy.kind]} without internet`;
  useEffect(() => {
    document.title = title;
  }, [title]);

  const heard = clockTime(heardAt() ?? copy.at, copy.timezone);
  const waiting = `${items.length} ${items.length === 1 ? "record" : "records"}`;
  const saved = searchParams.get("saved");
  return (
    <div
      className="contents"
      onClickCapture={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        const anchor = (e.target as Element).closest("a");
        if (!anchor || anchor.origin !== location.origin || anchor.target === "_blank") return;
        if (anchor.pathname === "/login") return;
        if (anchor.hash && anchor.pathname === location.pathname) return;
        // Every page is already here.
        e.preventDefault();
        go(anchor.pathname + anchor.search);
      }}
    >
      <AppShell
        org={{ name: me.org }}
        nav={navFor(me.roles, new Set(me.features))}
        user={{ displayName: me.name, roleLabel: roleLabel(me.roles) }}
        pendingSyncCount={items.length}
      >
        {link === "signed-out" ? (
          <CutBanner
            title="The internet is back"
            icon={<Wifi />}
            action={
              <a href="/login" className={buttonVariants({ variant: "accent" })}>
                Sign in
              </a>
            }
          >
            {items.length > 0
              ? `Sign in again as ${me.name}. Then ${waiting} are sent from here.`
              : "Sign in again to go on."}
          </CutBanner>
        ) : link === "ok" ? (
          <CutBanner
            title="The internet is back"
            icon={<Wifi />}
            action={
              <Button variant="accent" onClick={online}>
                Go on with internet
              </Button>
            }
          >
            {items.length > 0
              ? `${waiting} could not be sent yet. ${items.find((i) => i.lastError)?.lastError ?? ""}`
              : "Everything is sent. Finish this page, or go on with internet."}
          </CutBanner>
        ) : (
          <CutBanner
            title={`No internet since ${heard}. Go on working`}
            action={
              <Button variant="secondary" disabled={asking} onClick={() => void attempt()}>
                <RefreshCw aria-hidden="true" />
                {asking ? "Trying..." : "Try now"}
              </Button>
            }
          >
            {copy.kind === "desk"
              ? "Check-in, payments, extras and check-out are kept on this computer and sent by themselves later."
              : "Everything is kept on this device and sent by itself later."}
          </CutBanner>
        )}
        {saved && SAVED[saved] ? (
          <Alert tone="success" className="mb-6 w-full">
            {SAVED[saved]}
          </Alert>
        ) : null}
        <Page key={pathname} pathname={pathname} query={searchParams} />
      </AppShell>
    </div>
  );
}

function Page({ pathname, query }: { pathname: string; query: URLSearchParams }) {
  const { desk, file } = useOfflineDevice();
  const [page = "rooms", id, more] = pathname.split("/").filter(Boolean);
  if (file.copy.bar && page === "orders") {
    if (!id) return <OfflineOrders />;
    return id === "new" ? <OfflineNewOrder /> : <OfflineOrder id={id} />;
  }
  if (file.copy.kind === "bar")
    return page === "rooms" ? <OfflineNewOrder /> : <NeedsInternet home="/orders/new" />;
  if (page === "found") return <OfflineFound />;
  if (page === "clean") return <OfflineClean />;
  if (page === "repairs") return <OfflineRepairs />;
  if (!desk) return page === "rooms" ? <OfflineClean /> : <NeedsInternet home="/clean" />;
  const back = query.get("leaving");
  switch (page) {
    case "rooms":
      return id ? <OfflineRoom id={id} /> : <OfflineBoard query={query} />;
    case "today":
      return <OfflineToday />;
    case "calendar":
      return <OfflineCalendar query={query} />;
    case "bookings":
    case "bills":
      if (!id) return <OfflineBills />;
      if (id === "new") return <OfflineNewBooking />;
      if (more === "pay") return <OfflinePay id={id} leaving={back} />;
      return <OfflineStay booking={id} saved={query.get("saved")} />;
    case "receipt":
      return <OfflineReceipt receipt={id ?? ""} leaving={back} />;
    case "check-in":
      return <OfflineCheckIn booking={id ?? ""} />;
    case "check-out":
      return <OfflineCheckOut id={id ?? ""} />;
    case "walk-in":
      return <OfflineWalkIn query={query} />;
    case "close":
      return <OfflineCount />;
    default:
      return <NeedsInternet home="/rooms" />;
  }
}

function Nothing() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-4 py-10">
      <CorexMark className="size-12" />
      <h1 className="font-display text-3xl font-bold">You are offline</h1>
      <p className="text-[17px] text-ink-soft">
        There is no list of today on this device. The Owner can make a computer a front desk
        computer in Settings: then it goes on working without internet.
      </p>
      <p className="text-[17px] text-ink-soft">
        What you saved here without internet is kept on this device until the connection is back.
      </p>
      <p>
        <a
          href="/"
          className="inline-flex min-h-11 items-center font-semibold text-primary underline"
        >
          Try again
        </a>
      </p>
    </main>
  );
}
