"use client";

import {
  clearOfflineData,
  OfflineProvider,
  type SyncAction,
  useOffline,
} from "@corex/core/offline/react";
import { confirmLosing } from "@corex/product/components/confirm-losing";
import { GlobalSearch, NavigationProgress, type SearchHit, SkipLink } from "@corex/ui/shell";
import { cn } from "@corex/ui/lib/utils";
import { Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import type * as React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/logo-mark";
import { getNews, isWork, leaveBooks, sendWork } from "@/lib/books/device";
import type { MenuGroup } from "@/lib/shell";
import { FOLD_COOKIE, type View, VIEW_COOKIE } from "@/lib/view";
import { words } from "@/words";
import { PhoneMenu } from "./phone-menu";
import { SideMenu } from "./side-menu";
import { Status } from "./status";

export type FrameOrg = { name: string; place: string | null };
export type FrameUser = { name: string; role: string };

type Props = {
  org: FrameOrg;
  user: FrameUser;
  /** The menu of each view this person can choose. */
  menus: Partial<Record<View, MenuGroup[]>>;
  view: View;
  /** What the cookie of a view says (lib/view.ts). */
  viewCookies: Partial<Record<View, string>>;
  folded: boolean;
  /** The line above everything: the demo's, or the one about the subscription. */
  banner?: React.ReactNode;
  search: (text: string) => Promise<SearchHit[]>;
  signOut: () => Promise<void>;
  /** This device has a copy of the books and works without internet (lib/books). */
  keepsBooks: boolean;
  children: React.ReactNode;
};

/** A year; only how the screen looks is kept. */
function remember(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
}

/** The page frame, with this person's work that waits on the device (SPEC.md 10.2). */
export function Frame({ userId, sync, ...props }: Props & { userId: string; sync: SyncAction }) {
  const router = useRouter();
  const { keepsBooks } = props;
  const send = useCallback<SyncAction>(
    (form) => (keepsBooks && isWork(form) ? sendWork(form) : sync(form)),
    [keepsBooks, sync],
  );
  // The copy on this device stays up to date while somebody works.
  useEffect(() => {
    if (!keepsBooks) return;
    const get = () => {
      if (navigator.onLine) void getNews(userId).catch(() => undefined);
    };
    get();
    const timer = setInterval(get, 60_000);
    return () => clearInterval(timer);
  }, [keepsBooks, userId]);
  return (
    <OfflineProvider
      app="finance"
      userId={userId}
      send={send}
      onSynced={() => {
        if (keepsBooks) void getNews(userId).catch(() => undefined);
        router.refresh();
      }}
    >
      <Inside {...props} />
    </OfflineProvider>
  );
}

function Inside({
  org,
  user,
  menus,
  view: savedView,
  viewCookies,
  folded: savedFolded,
  banner,
  search,
  signOut,
  keepsBooks,
  children,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const { items, clear } = useOffline();
  // The choice counts at once; the server hears of it with the next page.
  const [chosen, setChosen] = useState<View | null>(null);
  const [folded, setFolded] = useState(savedFolded);
  const view = chosen && menus[chosen] ? chosen : savedView;
  const groups = menus[view] ?? [];
  // How high the line above everything is: the side menu ends at the edge of the screen.
  const bannerRef = useRef<HTMLDivElement>(null);
  const [above, setAbove] = useState(0);
  useEffect(() => {
    const line = bannerRef.current;
    if (!line) return;
    const watch = new ResizeObserver(() => setAbove(line.offsetHeight));
    watch.observe(line);
    return () => watch.disconnect();
  }, []);

  function changeView(next: View) {
    if (next === view) return;
    remember(VIEW_COOKIE, viewCookies[next] ?? "");
    setChosen(next);
    router.push("/");
    router.refresh();
  }

  function fold() {
    remember(FOLD_COOKIE, folded ? "open" : "folded");
    setFolded(!folded);
  }

  async function leave() {
    if (keepsBooks) {
      // Numbered invoices are never lost: they wait here for the person who made them.
      await leaveBooks();
      await clearOfflineData("finance", { keepUnsent: true });
    } else {
      if (!confirmLosing(items.length, "Signing out")) return;
      await clear();
    }
    await signOut();
  }

  const shared = {
    user,
    groups,
    pathname,
    view,
    onView: changeView,
    onSignOut: () => void leave(),
  };
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <NavigationProgress />
      <SkipLink />
      {/* On paper only the page itself. */}
      <div ref={bannerRef} className="print:hidden">
        {banner}
      </div>
      <div className="flex flex-1 items-stretch">
        <div className="contents print:hidden">
          <SideMenu {...shared} org={org} above={above} folded={folded} onFold={fold} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="bg-menu flex items-center justify-between gap-2.5 px-4 py-2 md:gap-5 md:bg-transparent md:px-6 md:pt-4 md:pb-0 lg:px-9 print:hidden">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 md:hidden">
              <LogoMark className="size-[30px] shrink-0" />
              <p className="line-clamp-2 min-w-0 font-display text-[17px] leading-tight font-bold">
                {org.name}
              </p>
            </div>
            <GlobalSearch
              search={search}
              groups={Object.entries(words.menu.found)}
              description={words.menu.searchAbout}
              placeholder={words.menu.searchFor}
              trigger={
                <button
                  type="button"
                  aria-keyshortcuts="Control+K Meta+K"
                  className={cn(
                    "text-menu-text inline-flex size-11 shrink-0 items-center justify-center rounded-[10px]",
                    "transition-colors duration-150 hover:text-primary",
                    "md:border-button-edge md:w-full md:max-w-[420px] md:min-w-0 md:shrink md:justify-start md:gap-2.5 md:border md:bg-background md:px-3.5 md:text-[15px] md:text-muted md:hover:border-primary md:hover:text-muted",
                  )}
                >
                  <Search className="size-5 shrink-0" aria-hidden="true" />
                  <span className="sr-only md:not-sr-only md:min-w-0 md:text-left">
                    <span className="sr-only">{words.menu.search}. </span>
                    <span className="block truncate">{words.menu.searchFor}</span>
                  </span>
                </button>
              }
            />
            <Status />
          </header>
          <main
            id="main"
            tabIndex={-1}
            className="min-w-0 flex-1 px-4 pt-4 pb-28 transition-opacity duration-200 outline-none aria-busy:opacity-50 motion-reduce:transition-none md:px-6 md:pt-6 md:pb-10 lg:px-9"
          >
            <div className="mx-auto max-w-[1240px]">{children}</div>
          </main>
        </div>
      </div>
      <div className="contents print:hidden">
        <PhoneMenu {...shared} />
      </div>
    </div>
  );
}
