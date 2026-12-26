"use client";

import { useOffline } from "@corex/core/offline/react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@corex/ui/components/dropdown-menu";
import { cn } from "@corex/ui/lib/utils";
import { DemoBanner, GuidedTour, type GuidedTourStop, type TourState } from "@corex/ui/shell";
import { ArrowUpRight, ChevronDown, Loader2, Map as MapIcon, Repeat } from "lucide-react";
import { useState, useSyncExternalStore, useTransition } from "react";
import type { EnterDemo } from "../demo";
import { confirmLosing } from "./confirm-losing";
import { isLeaving } from "../leaving";
import { RoleIcon } from "./role-icon";

export type DemoBarAccount = { slug: string; label: string; name: string };

type Props = {
  /** Which demo this is; the welcome message is remembered per demo and role. */
  demo: string;
  orgName: string;
  accounts: DemoBarAccount[];
  /** Slug of the account signed in now. */
  current: string;
  /** Empty: no tour here. */
  stops: GuidedTourStop[];
  quoteUrl: string;
  /** Changes to another published demo account. */
  enter: EnterDemo;
};

const SEEN = "corex-demo-tour-seen";

/** Bumping the version shows the welcome message again after a large change. */
const seenKey = (tour: string) => `corex-tour-${tour}-v1`;

function hasSeen(tour: string): boolean {
  try {
    return window.localStorage.getItem(seenKey(tour)) !== null;
  } catch {
    // Storage can be refused (private browsing): do not greet the visitor on every page.
    return true;
  }
}

/** The welcome message shows once per role on a device; true on the server so it never flashes. */
function useSeen(tour: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      window.addEventListener(SEEN, notify);
      return () => window.removeEventListener(SEEN, notify);
    },
    () => hasSeen(tour),
    () => true,
  );
}

const SWITCHER_STOP: GuidedTourStop = {
  name: "Seeing it as someone else",
  title: "Now be someone else",
  text: "Switch here at any time to see what another person sees. Each role has its own tour.",
  target: "[data-tour-roles]",
};

/** The top line of every demo page: the tour, the role switcher and "Get this system". */
export function DemoBar(props: Props) {
  const { items, clear } = useOffline();
  return <Bar {...props} waiting={items.length} clear={clear} />;
}

/** The same line on pages for guests, which keep nothing on the device. */
export function GuestDemoBar(props: Props) {
  return <Bar {...props} waiting={0} clear={nothing} />;
}

const nothing = () => Promise.resolve();
const never = () => () => undefined;

/** True inside a frame: presenter mode has its own top line. */
function useFramed(): boolean {
  return useSyncExternalStore(
    never,
    () => window.self !== window.top,
    () => false,
  );
}

function Bar({
  demo,
  orgName,
  accounts,
  current,
  stops,
  quoteUrl,
  enter,
  waiting,
  clear,
}: Props & {
  /** Records on this device that are not sent yet. */
  waiting: number;
  clear: () => Promise<void>;
}) {
  const framed = useFramed();
  const tour = `${demo}-${current}`;
  const seen = useSeen(tour);
  const [state, setState] = useState<TourState>(null);
  const [asking, startTransition] = useTransition();
  const [leaving, setLeaving] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const me = accounts.find((a) => a.slug === current);
  // Until the page of the other role is on the screen.
  const pending = asking || (leaving && target !== current);
  const going = pending ? accounts.find((a) => a.slug === target) : undefined;

  function change(next: TourState) {
    if (!seen) {
      try {
        window.localStorage.setItem(seenKey(tour), "1");
      } catch {
        // Nothing to remember it with; the message closes all the same.
      }
      window.dispatchEvent(new Event(SEEN));
    }
    setState(next);
  }

  function switchTo(account: DemoBarAccount) {
    if (pending || account.slug === current) return;
    if (!navigator.onLine) {
      setError("You need internet to change roles.");
      return;
    }
    if (!confirmLosing(waiting, "Changing roles")) return;
    setError(null);
    setLeaving(false);
    setTarget(account.slug);
    startTransition(async () => {
      try {
        await clear();
        const result = await enter(account.slug);
        if (result.status === "error") setError(result.message ?? "That did not work. Try again.");
      } catch (failure) {
        if (isLeaving(failure)) setLeaving(true);
        else setError("The demo could not be reached. Check your internet and try again.");
      }
    });
  }

  if (framed) return null;
  return (
    <>
      <DemoBanner quoteUrl={quoteUrl}>
        {stops.length > 0 ? (
          <button
            type="button"
            onClick={() => change("welcome")}
            className="order-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 font-semibold text-white hover:underline md:order-none"
          >
            <MapIcon className="size-4" aria-hidden="true" />
            Take the tour
          </button>
        ) : null}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            data-tour-roles=""
            disabled={pending}
            className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-lg bg-background px-3 font-semibold text-primary-dark transition-colors duration-150 hover:bg-tint"
          >
            {pending ? (
              <Loader2
                className="size-4 shrink-0 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <Repeat className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">
              <span className="font-medium max-[420px]:sr-only">
                {going ? "Changing to" : "Viewing as"}
              </span>{" "}
              {(going ?? me)?.label ?? "Visitor"}
            </span>
            <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[min(20rem,calc(100vw-1.5rem))]">
            <DropdownMenuLabel className="text-sm text-muted">
              See it as someone else
            </DropdownMenuLabel>
            {accounts.map((a) => {
              const here = a.slug === current;
              return (
                <DropdownMenuItem
                  key={a.slug}
                  onSelect={() => switchTo(a)}
                  aria-current={here ? "true" : undefined}
                  className={cn("py-1.5 [&_svg]:text-primary", here && "bg-tint")}
                >
                  <span aria-hidden="true">
                    <RoleIcon slug={a.slug} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="font-semibold">{a.label}</span>
                    <span className="truncate text-[13px] font-normal text-muted">{a.name}</span>
                  </span>
                  {here ? (
                    <span className="text-[13px] font-semibold text-primary-dark">
                      You are here
                    </span>
                  ) : null}
                </DropdownMenuItem>
              );
            })}
            <div className="md:hidden">
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <a href={quoteUrl}>
                  <ArrowUpRight aria-hidden="true" />
                  Get this system
                </a>
              </DropdownMenuItem>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </DemoBanner>
      {error ? (
        <p role="alert" className="bg-danger-subtle px-4 py-2 text-center text-[15px] text-danger">
          {error}
        </p>
      ) : null}
      {stops.length > 0 ? (
        <GuidedTour
          state={state ?? (seen ? null : "welcome")}
          onChange={change}
          stops={[...stops, SWITCHER_STOP]}
          welcomeTitle={`You are the ${me?.label ?? "visitor"}`}
          welcomeLead={`Let us show you around ${orgName}. It takes about a minute.`}
        />
      ) : null}
    </>
  );
}
