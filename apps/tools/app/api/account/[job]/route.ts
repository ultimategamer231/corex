// The free accounts, for the pages of Corex Tools (docs/tools-plan.md, ACC-01 to ACC-08).
// Each answer has a `state`, which the page turns into words. Problems never say more.
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { z } from "zod";
import {
  AccountsOff,
  changeEmail,
  changePerson,
  deletePerson,
  shareSignIn,
  signIn,
  signOut,
  startCode,
  stopNews,
  whoIs,
} from "@/lib/server/accounts";
import { fromOwnPage, isJob, jobs, readSmall, visitorOf } from "@/lib/server/requests";

class BadAnswer extends Error {}

const live = process.env.NODE_ENV === "production";
/** The prefix ties the cookie to this one address, not to every page under corexlr.com. */
const COOKIE = live ? "__Host-corex-tools" : "corex-tools";
const DAYS = 90;
/**
 * Tells the pages that somebody is signed in here, so that nobody else is asked about it.
 * Scripts can read it and it says nothing more. lib/account.ts writes "out" into it when a
 * person signs out without internet.
 */
const SIGN = "corex-tools-in";

const say = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const everywhere = { sameSite: "lax", path: "/" } as const;

export async function POST(request: Request, { params }: { params: Promise<{ job: string }> }) {
  const { job } = await params;
  if (!isJob(job)) return say({ state: "bad" }, 404);
  if (!fromOwnPage(request)) return say({ state: "bad" }, 403);
  const body = await readSmall(request);
  const jar = await cookies();
  const secret = jar.get(COOKIE)?.value;

  /** Keeps the phone signed in; on a shared computer until the browser closes. */
  const remember = (value: string, shared: boolean) => {
    const until = shared ? {} : { maxAge: DAYS * 86_400 };
    jar.set(COOKIE, value, { httpOnly: true, secure: live, ...everywhere, ...until });
    jar.set(SIGN, "yes", { ...everywhere, ...until });
  };
  const forget = () => {
    jar.set(COOKIE, "", { httpOnly: true, secure: live, ...everywhere, maxAge: 0 });
    jar.set(SIGN, "", { ...everywhere, maxAge: 0 });
  };
  /** What the page must be told, checked; the wrong shape is refused before anything runs. */
  const told = <T extends z.ZodType>(schema: T): z.output<T> => {
    const result = schema.safeParse(body);
    if (!result.success) throw new BadAnswer();
    return result.data;
  };
  const out = () => {
    if (secret || jar.has(SIGN)) forget();
    return say({ state: "out" });
  };

  try {
    switch (job) {
      case "code":
        return say({ state: await startCode(told(jobs.code).email, visitorOf(request)) });
      case "sign-in": {
        const wanted = told(jobs["sign-in"]);
        const result = await signIn(wanted);
        if (result.state !== "in") return say(result);
        // The code is used now, so nothing after this may keep the person out.
        remember(result.secret, wanted.shared);
        // An older sign-in of this phone ends. Its secret is gone from here in any case.
        if (secret) await signOut(secret).catch(() => undefined);
        return say({ state: "in", person: result.person });
      }
      case "me": {
        const { shared } = told(jobs.me);
        if (secret && shared) await shareSignIn(secret);
        const person = secret ? await whoIs(secret) : null;
        if (!secret || !person) return out();
        // Being used renews the 90 days, here and in the database.
        if (shared || !person.shared) remember(secret, person.shared);
        return say({ state: "in", person });
      }
      case "change": {
        const { name, news } = told(jobs.change);
        const person = secret ? await changePerson(secret, name, news) : null;
        return person ? say({ state: "in", person }) : out();
      }
      case "change-email": {
        const { email, code } = told(jobs["change-email"]);
        const result = secret ? await changeEmail(secret, email, code) : null;
        return !result || result.state === "out" ? out() : say(result);
      }
      case "sign-out":
        told(jobs["sign-out"]);
        // This phone forgets the account first, also when the database does not answer.
        if (secret || jar.has(SIGN)) forget();
        if (secret) await signOut(secret);
        return say({ state: "out" });
      case "delete":
        told(jobs.delete);
        // Signed out already means that nothing was deleted, and the page must say so.
        if (!secret || !(await deletePerson(secret))) return out();
        forget();
        return say({ state: "deleted" });
      case "stop":
        return say({ state: (await stopNews(told(jobs.stop).stop)) ? "stopped" : "unknown" });
    }
  } catch (problem) {
    if (problem instanceof BadAnswer) return say({ state: "bad" }, 400);
    if (problem instanceof AccountsOff) {
      // The reason, for the server's log: it holds no name, address or code.
      process.stderr.write(`[accounts] ${job}: ${problem.message}\n`);
      return say({ state: "off" }, 503);
    }
    throw problem;
  }
}
