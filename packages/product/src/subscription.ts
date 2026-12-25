// The client's subscription, as this system sees it (docs/no-grace-plan.md, SPEC-ADMIN.md
// 9.8). Corex Admin says until which day the system is open; after that day it can be looked
// at and exported for 30 days, and then it is closed. Rules that must stay true:
//   * without COREX_SYSTEM_ID (demos, development) nothing is checked;
//   * no answer from Corex Admin never closes anything: only an answer that Corex Admin gave
//     after the last open day does;
//   * the answer holds dates and nothing else, so a remembered answer is right at midnight.
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { productEnv } from "./env";
import { type Say, writeToCorex } from "./corex";
import type { FormState } from "./form-state";
import { date, todayIso } from "./format";

const day = z.iso.date();
const answerSchema = z.object({
  /** The day on which Corex Admin said this. */
  today: day,
  open_until: day.nullable(),
  view_until: day.nullable(),
  unpaid: z.boolean(),
  stopping: z.boolean(),
});
export type SubscriptionAnswer = z.infer<typeof answerSchema>;

export type Access = {
  /** open: as always. view: look, print and export. closed: one page that says so. */
  mode: "open" | "view" | "closed";
  answer: SubscriptionAnswer | null;
};

const OPEN: Access = { mode: "open", answer: null };
const ANSWER_MS = 30 * 60_000;
/** While it is not open, and after a failure: a payment opens the system within a minute. */
const RETRY_MS = 60_000;
const WAIT_MS = 4_000;

export function modeOf(answer: SubscriptionAnswer | null, today: string): Access["mode"] {
  if (!answer?.open_until || today <= answer.open_until) return "open";
  // An answer from before the last day does not know whether they paid since.
  if (answer.today <= answer.open_until) return "open";
  return answer.view_until && today <= answer.view_until ? "view" : "closed";
}

/** Whether to ask again now, `age` milliseconds after the last answer. */
export function shouldAsk(answer: SubscriptionAnswer | null, age: number, today: string): boolean {
  if (age >= ANSWER_MS) return true;
  const past = !answer || (answer.open_until !== null && today > answer.open_until);
  return past && age >= RETRY_MS;
}

/** The address to ask, or null when this system is not connected. */
export function systemUrl(env: Record<string, string | undefined>): URL | null {
  const id = z.uuid().safeParse(env.COREX_SYSTEM_ID?.trim());
  if (!id.success) return null;
  try {
    const url = new URL(
      `/api/system/${id.data}`,
      env.COREX_ADMIN_URL?.trim() || "https://admin.corexlr.com",
    );
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return url.protocol === "https:" || local ? url : null;
  } catch {
    return null;
  }
}

async function ask(url: URL): Promise<SubscriptionAnswer | null> {
  try {
    const response = await fetch(url, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(WAIT_MS),
    });
    if (!response.ok) return null;
    return answerSchema.parse(await response.json());
  } catch {
    return null;
  }
}

// Remembered in this server's memory, for as long as it runs.
let known: { answer: SubscriptionAnswer | null; at: number } = { answer: null, at: 0 };
let asking: Promise<void> | null = null;

/** What this system may do today. */
export async function getAccess(): Promise<Access> {
  // Always at the visit: a page made during the build would keep that day's answer.
  await connection();
  if (productEnv().demo) return OPEN;
  const url = systemUrl(process.env);
  if (!url) return OPEN;
  const today = todayIso();
  if (shouldAsk(known.answer, Date.now() - known.at, today)) {
    asking ??= ask(url)
      .then((answer) => {
        // No answer: keep the last one, which only counts when it was given after the last day.
        known = { answer: answer ?? known.answer, at: Date.now() };
      })
      .finally(() => {
        asking = null;
      });
    await asking;
  }
  return { mode: modeOf(known.answer, today), answer: known.answer };
}

/** Sends everyone to the page that says the system is closed. */
export async function requireNotClosed(): Promise<void> {
  if ((await getAccess()).mode === "closed") redirect("/closed");
}

/** Why nothing can be saved now, for the staff; null when all is open. */
export async function whyNotSaved(): Promise<string | null> {
  const { mode, answer } = await getAccess();
  if (mode === "open") return null;
  return mode === "view"
    ? `Nothing new can be saved: the subscription ended on ${date(answer?.open_until)}. You can still look at, print and export everything until ${date(answer?.view_until)}.`
    : "This system is closed. Nothing was saved.";
}

/** The same for guests, patients and members, who have nothing to do with the bill. */
export async function closedForGuests(): Promise<FormState | null> {
  return (await getAccess()).mode === "open"
    ? null
    : { status: "error", message: "This is not possible right now. Please ask the staff." };
}

export type Notice = { tone: "soon" | "view"; text: string; contact: string };

const days = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * The line at the top of every page: for the client's own Admin from the day the invoice is
 * sent (30 days before the end of a year), for all staff in the last 3 days and after.
 */
export function noticeFor(
  { mode, answer }: Access,
  { isAdmin, orgName, today }: { isAdmin: boolean; orgName: string; today: string },
): Notice | null {
  if (!answer?.open_until || mode === "closed") return null;
  const last = date(answer.open_until);
  const say = (what: Say) => writeToCorex(what, orgName);
  if (mode === "view") {
    return {
      tone: "view",
      text: `Your subscription ended on ${last}. You can look, print and export until ${date(answer.view_until)}. Nothing new can be saved.`,
      contact: say("paid"),
    };
  }
  const left = days(today, answer.open_until);
  if (left > 30 || (!isAdmin && left >= 3) || !(answer.unpaid || answer.stopping)) return null;
  const when = left <= 0 ? "today" : left === 1 ? "tomorrow" : `in ${left} days, on ${last}`;
  return {
    tone: "soon",
    text: answer.stopping
      ? `This system stops ${when}. After that you can look and export for 30 days.`
      : `Your subscription ends ${when}. ${isAdmin ? "Pay the invoice Corex sent you to keep working." : "Tell your office if this is new to them."}`,
    contact: say(answer.stopping ? "stay" : "pay"),
  };
}
