"use client";

import { waitingRecords } from "@corex/core/offline";
import { clearOfflineData, OfflineProvider, useOffline } from "@corex/core/offline/react";
import { Button } from "@corex/ui/components/button";
import { toast } from "@corex/ui/components/sonner";
import { AppShell, type AppShellProps } from "@corex/ui/shell";
import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { clockTime } from "@/lib/board";
import { type Answer, APP, heardAt, readFile, sendWork, talk } from "@/lib/offline/device";
import { usable } from "@/lib/offline/state";
import type { Me } from "@/lib/offline/types";
import { CLEANERS, hasAnyRole } from "@/lib/roles";
import { CutBanner } from "./offline/banner";

type Props = Omit<AppShellProps, "pendingSyncCount" | "onSignOut"> & {
  me: Me;
  signOut: () => Promise<void>;
};

/**
 * The app shell with the talk to the server that a front desk needs (HOT-12): every minute it
 * says that this computer is there, and stores what the desk needs when the internet goes away.
 */
export function HotelShell({ me, ...shell }: Props) {
  const router = useRouter();
  return (
    <OfflineProvider app={APP} userId={me.id} send={sendWork} onSynced={() => router.refresh()}>
      <Live me={me} {...shell} />
    </OfflineProvider>
  );
}

function Live({ me, signOut, children, ...shell }: Props) {
  const { items, syncNow } = useOffline();
  const router = useRouter();
  const [link, setLink] = useState<Answer>("ok");
  // The offline desk has something to work with, on this device.
  const [ready, setReady] = useState(false);
  const [others, setOthers] = useState(0);
  const talks = hasAnyRole(me.roles, CLEANERS);
  const busy = useRef(false);
  const wasCut = useRef(false);

  const beat = useCallback(async () => {
    if (busy.current || !talks) return;
    busy.current = true;
    try {
      // First what is waiting, so the server hears that nothing waits any more.
      if (navigator.onLine) await syncNow();
      const answer = await talk(me);
      const file = await readFile();
      setReady(file?.me.id === me.id && usable(file.copy, new Date(Date.now() + file.offset)));
      setOthers((await waitingRecords(APP)).length);
      setLink(answer);
      // The page may show what was true before the internet went away.
      if (answer === "ok" && wasCut.current) router.refresh();
      wasCut.current = answer === "cut";
    } finally {
      busy.current = false;
    }
  }, [me, router, syncNow, talks]);

  const latest = useRef(beat);
  useEffect(() => {
    latest.current = beat;
  }, [beat]);
  useEffect(() => {
    const run = () => void latest.current().catch(() => undefined);
    const seen = () => {
      if (document.visibilityState === "visible") run();
    };
    run();
    const timer = window.setInterval(run, link === "cut" ? 15_000 : 60_000);
    window.addEventListener("online", run);
    window.addEventListener("offline", run);
    document.addEventListener("visibilitychange", seen);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", run);
      window.removeEventListener("offline", run);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [link]);
  // Something was done or another page was opened: the copy follows soon, so the last thing
  // before the internet goes away is in it.
  useEffect(() => {
    const timer = window.setTimeout(() => void latest.current().catch(() => undefined), 1_000);
    return () => window.clearTimeout(timer);
  }, [children]);

  const cut = link === "cut" && ready;
  const goOn = (path = location.pathname + location.search) => {
    // Kept on the device by the service worker, so it opens at once. The router would ask the
    // server for it.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load on purpose
    location.assign(`/~offline#${path}`);
  };
  const foreign = others - items.length;
  return (
    <div
      className="contents"
      onClickCapture={(e) => {
        if (!cut || e.metaKey || e.ctrlKey || e.shiftKey) return;
        const anchor = (e.target as Element).closest("a");
        if (!anchor || anchor.origin !== location.origin || anchor.target === "_blank") return;
        if (anchor.hash && anchor.pathname === location.pathname) return;
        e.preventDefault();
        goOn(anchor.pathname + anchor.search);
      }}
      onSubmitCapture={(e) => {
        if (!cut) return;
        // This form needs the server. What was typed stays where it is.
        e.preventDefault();
        e.stopPropagation();
        toast.error('There is no internet. Press "Go on without internet" first.');
      }}
    >
      <AppShell
        {...shell}
        pendingSyncCount={items.length}
        onSignOut={async () => {
          const n = items.length;
          if (
            n > 0 &&
            !window.confirm(
              `${n} ${n === 1 ? "record is" : "records are"} not sent yet. ${n === 1 ? "It stays" : "They stay"} on this computer until you sign in here again. Sign out?`,
            )
          )
            return;
          await clearOfflineData(APP, { keepUnsent: true });
          await signOut();
        }}
      >
        {cut ? (
          <CutBanner
            title={`No internet since ${clockTime(heardAt(), Intl.DateTimeFormat().resolvedOptions().timeZone)}`}
            action={
              <Button variant="accent" onClick={() => goOn()}>
                Go on without internet
                <ArrowRight aria-hidden="true" />
              </Button>
            }
          >
            You can go on working. Everything is kept on this device and sent by itself later.
          </CutBanner>
        ) : null}
        {foreign > 0 ? (
          <p
            role="status"
            className="mb-6 rounded-lg bg-info-subtle px-4 py-3 text-[15px] text-ink"
          >
            {foreign === 1 ? "1 record" : `${foreign} records`} of somebody else on this device{" "}
            {foreign === 1 ? "is" : "are"} not sent yet. That person signs in here to send{" "}
            {foreign === 1 ? "it" : "them"}.
          </p>
        ) : null}
        {children}
      </AppShell>
    </div>
  );
}
