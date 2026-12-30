"use client";

import { OfflineProvider, type SyncAction } from "@corex/core/offline/react";
import { Button } from "@corex/ui/components/button";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/logo-mark";
import { Status } from "@/components/frame/status";
import { type Device, isWork, readDevice, sendWork } from "@/lib/books/device";
import { words } from "@/words";
import { BooksView } from "./books-view";

const W = words.offlinePage;
const D = words.device;

// A form of another page goes the usual way, as soon as that page is there again.
const send: SyncAction = (form) =>
  isWork(form)
    ? sendWork(form)
    : Promise.resolve({ status: "error", message: D.problems.later } as const);

/** What the service worker shows without internet: the books, if this device keeps them. */
export function OfflineRoot() {
  const [device, setDevice] = useState<Device | null>(null);
  const [online, setOnline] = useState(false);
  useEffect(() => {
    if (location.pathname === "/device")
      void readDevice().then(
        (d) => setDevice(d?.user ? d : null),
        () => undefined,
      );
    const back = () => setOnline(navigator.onLine);
    window.addEventListener("online", back);
    window.addEventListener("offline", back);
    return () => {
      window.removeEventListener("online", back);
      window.removeEventListener("offline", back);
    };
  }, []);

  if (!device)
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-4 py-10">
        <LogoMark className="size-12" />
        <h1 className="font-display text-3xl font-bold">{W.title}</h1>
        <p className="text-[17px] text-ink-soft">{W.about}</p>
        <p>
          <a
            href="/"
            className="inline-flex min-h-11 items-center font-semibold text-primary underline"
          >
            {W.again}
          </a>
        </p>
      </main>
    );
  return (
    <OfflineProvider app="finance" userId={device.user} send={send}>
      <div className="min-h-dvh bg-surface">
        <header className="flex items-center justify-between gap-3 px-4 py-2 md:px-6 md:pt-4 lg:px-9">
          <LogoMark className="size-[30px]" />
          <Status />
        </header>
        <main className="mx-auto max-w-[1240px] px-4 pt-4 pb-10 md:px-6">
          <h1 className="mb-5 text-[26px] font-bold md:text-[32px]">{D.title}</h1>
          {online ? (
            <p role="status" className="mb-5 flex flex-wrap items-center gap-3">
              {D.back}
              <Button variant="secondary" onClick={() => location.reload()}>
                {D.goOn}
              </Button>
            </p>
          ) : null}
          <BooksView userId={device.user} />
        </main>
      </div>
    </OfflineProvider>
  );
}
