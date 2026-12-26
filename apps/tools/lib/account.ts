"use client";

// Who is signed in on this phone (docs/tools-plan.md, "Accounts"). The proof is a cookie that
// scripts cannot read; what is kept here is only for showing the name and for downloads
// without the line when there is no internet (ACC-07).
import { useEffect, useSyncExternalStore } from "react";
import { currentKeeping, readDraft, removeDraft, subscribeStore, writeDraft } from "./store";

export type Person = {
  email: string;
  name: string;
  news: boolean;
  newsAt: string;
  since: string;
  until: string;
  shared: boolean;
};

/** Every answer of the account address (app/api/account), and what can go wrong on the way. */
export type AnswerState =
  | "in"
  | "out"
  | "sent"
  | "name"
  | "deleted"
  | "stopped"
  | "unknown"
  | "wait"
  | "often"
  | "full"
  | "mail"
  | "wrong"
  | "over"
  | "taken"
  | "bad"
  | "off"
  | "offline";
export type Answer = { state: AnswerState; person?: Person };

/** A sign-out that is on its way; its answer would end a sign-in that was faster. */
let leaving: Promise<unknown> = Promise.resolve();

/** The only place in Corex Tools that sends something (TOOL-01). */
export async function askServer(job: string, told: object = {}): Promise<Answer> {
  if (!navigator.onLine) return { state: "offline" };
  if (job !== "sign-out") await leaving;
  try {
    const answer = await fetch(`/api/account/${job}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(told),
      signal: AbortSignal.timeout(30_000),
    });
    return (await answer.json()) as Answer;
  } catch {
    return { state: navigator.onLine ? "off" : "offline" };
  }
}

const KEY = "account";
const CHANNEL = "corex-tools-account";
const SIGN = "corex-tools-in";

/** undefined: not known yet. null: nobody is signed in here. */
let person: Person | null | undefined;
let started = false;
/** An answer that comes after the person signed out, or in as somebody else, is too old. */
let turn = 0;
let channel: BroadcastChannel | null = null;
const listeners = new Set<() => void>();

const signedIn = (p: Person | null) => (p && Date.parse(p.until) > Date.now() ? p : null);

function show(next: Person | null) {
  person = signedIn(next);
  for (const listener of listeners) listener();
  // Also when the name arrives only after somebody said that this computer is shared.
  if (person && !person.shared && currentKeeping() === "memory") void endWithBrowser(person);
}

/** Shows and keeps it here, and in the other open tabs. */
function set(next: Person | null) {
  turn++;
  show(next);
  channel?.postMessage(next);
  void (next ? writeDraft(KEY, next) : removeDraft(KEY)).catch(() => undefined);
}

function readPerson(saved: unknown): Person | null {
  if (typeof saved !== "object" || saved === null) return null;
  const p = saved as Partial<Person>;
  return typeof p.email === "string" && typeof p.name === "string" && typeof p.until === "string"
    ? (saved as Person)
    : null;
}

const sign = () => new RegExp(`(?:^|; )${SIGN}=(\\w+)`).exec(document.cookie)?.[1];

async function start() {
  channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
  channel?.addEventListener("message", (event: MessageEvent<Person | null>) => {
    turn++;
    show(event.data);
  });
  subscribeStore(() => {
    if (currentKeeping() === "memory" && person && !person.shared) void endWithBrowser(person);
  });
  window.addEventListener("online", () => void refresh());
  const now = turn;
  const saved = readPerson(await readDraft(KEY).catch(() => null));
  if (now !== turn) return;
  const known = sign() === "out" ? null : signedIn(saved);
  // The browser forgot the name but not the sign-in: the server is asked before anything shows.
  if (known || sign() !== "yes" || !navigator.onLine) show(known);
  await refresh();
}

/** Asks whether the sign-in is still good, only where there is one. It also renews it. */
async function refresh() {
  if (sign() === "out") {
    leaving = askServer("sign-out");
    return;
  }
  if (!person && sign() !== "yes") return;
  const now = turn;
  const answer = await askServer("me");
  if (now !== turn) return;
  if (answer.state === "in" && answer.person) set(answer.person);
  else if (answer.state === "out") set(null);
  else if (person === undefined) show(null);
}

/** Somebody said now that this computer is shared. */
let ending = false;
async function endWithBrowser(before: Person) {
  if (ending) return;
  ending = true;
  const answer = await askServer("me", { shared: true });
  if (answer.state === "in" && answer.person) set(answer.person);
  else {
    // Without an answer the sign-in ends at the next visit with internet.
    if (answer.state !== "out") markOut();
    set(answer.state === "out" ? null : { ...before, shared: true });
  }
  ending = false;
}

/** The server takes this mark and the sign-in away together, now or at the next visit. */
function markOut() {
  document.cookie = `${SIGN}=out; path=/; samesite=lax; max-age=${90 * 86_400}`;
}

export function useAccount(): Person | null | undefined {
  useEffect(() => {
    if (started) return;
    started = true;
    void start();
  }, []);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => person,
    () => undefined,
  );
}

export const keepPerson = (next: Person | null) => set(next);

/** On a computer that is not the person's own, the sign-in ends with the browser. */
export const onShared = () => currentKeeping() !== "keep";

/** Signs this phone out, at once and also when there is no internet at the moment. */
export function signOutHere() {
  const was = Boolean(person) || sign() === "yes";
  set(null);
  if (!was) return;
  markOut();
  leaving = askServer("sign-out");
}

export const firstName = ({ name }: Person) => name.trim().split(/\s+/)[0] ?? name;
