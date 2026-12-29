"use client";

import { Button } from "@corex/ui/components/button";
import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { cn } from "@corex/ui/lib/utils";
import { ArrowLeft } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Panel, ToolPage } from "@/components/tool-page";
import type { ToolId } from "@/content/tools";
import { type AnswerState, askServer, keepPerson, onShared, type Person } from "@/lib/account";
import { useDeviceWord } from "@/lib/device";
import { removeDraft } from "@/lib/store";
import { useDraft } from "@/lib/use-draft";
import { NewCode, NewsTick, Trouble } from "./parts";

const CODE_LASTS = 10 * 60_000;

/**
 * What was typed so far. It is kept like any other work, because many phones close this page
 * while the person looks for the code in the email app.
 */
type Joining = { name: string; email: string; news: boolean; sentAt: number };
const empty: Joining = { name: "", email: "", news: false, sentAt: 0 };
function readJoining(saved: unknown): Joining {
  if (typeof saved !== "object" || saved === null) return empty;
  const { name, email, news, sentAt } = saved as Partial<Joining>;
  return {
    name: typeof name === "string" ? name : "",
    email: typeof email === "string" ? email : "",
    news: news === true,
    sentAt: typeof sentAt === "number" && Date.now() - sentAt < CODE_LASTS ? sentAt : 0,
  };
}

/** The file that waits while a person makes an account. */
export type Waiting = { name: string; picture: ReactNode };

const looksLikeEmail = (value: string) => /^[^\s@,]+@[^\s@,]+\.[^\s@,]{2,}$/.test(value.trim());

/**
 * Making an account and signing in: an address, a code from the email, and the name when the
 * address is new. Nobody is told whether an address has an account (ACC-04).
 */
export function Join({
  mode,
  onMode,
  tool,
  waiting,
  onDone,
  onBack,
  trail,
  notice,
}: {
  mode: "join" | "sign-in";
  onMode: (mode: "join" | "sign-in") => void;
  /** Where the person comes from: the first tool of a new account. */
  tool: ToolId | null;
  waiting?: Waiting;
  onDone: (person: Person) => void;
  /** Back to the download with the line. */
  onBack?: () => void;
  trail: { name: string; path?: string }[];
  /** Said above the form, such as "You are signed out." */
  notice?: string;
}) {
  const { value: joining, set, ready } = useDraft("joining", readJoining);
  const [code, setCode] = useState("");
  const [asksName, setAsksName] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<AnswerState | null>(null);
  const [missing, setMissing] = useState<{ name?: string; email?: string; code?: string }>({});
  const device = useDeviceWord();
  const step = asksName ? "name" : joining.sentAt ? "code" : "details";

  // A new step starts at the top, like a new page, and is read out.
  const before = useRef(step);
  useEffect(() => {
    if (!ready || before.current === step) return;
    before.current = step;
    window.scrollTo({ top: 0, behavior: "instant" });
    document.getElementById("title")?.focus({ preventScroll: true });
  }, [ready, step]);

  const type = (part: Partial<Joining>) => {
    setMissing({});
    set((now) => ({ ...now, ...part }));
  };

  async function sendCode() {
    setBusy(true);
    setTrouble(null);
    // The box can change while this is on its way; the code goes to this address.
    const email = joining.email;
    const { state } = await askServer("code", { email });
    setBusy(false);
    setCode("");
    // "wait": the last code is less than a minute old, and still good.
    if (state === "sent") type({ email, sentAt: Date.now() });
    else if (state === "wait") type({ email, sentAt: joining.sentAt || Date.now() });
    else setTrouble(state);
  }

  async function signIn() {
    setBusy(true);
    setTrouble(null);
    const answer = await askServer("sign-in", {
      email: joining.email,
      code,
      // Without a name the server asks for one, after the code.
      ...(joining.name.trim() && (mode === "join" || asksName)
        ? { name: joining.name, news: joining.news }
        : {}),
      tool,
      shared: onShared(),
    });
    setBusy(false);
    if (answer.state === "in" && answer.person) {
      void removeDraft("joining").catch(() => undefined);
      keepPerson(answer.person);
      onDone(answer.person);
    } else if (answer.state === "name") {
      setAsksName(true);
    } else {
      // A new code can be asked for on the page before.
      if (answer.state === "over" || answer.state === "wrong") setAsksName(false);
      setTrouble(answer.state);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const wrong: typeof missing = {};
    if (step === "code") {
      if (code.replace(/\D/g, "").length !== 6) wrong.code = "Type the 6 numbers from the email.";
    } else {
      if ((mode === "join" || step === "name") && !joining.name.trim())
        wrong.name = "Type your name.";
      if (!looksLikeEmail(joining.email))
        wrong.email = "Type your whole email address, such as mary@example.com.";
    }
    setMissing(wrong);
    if (Object.keys(wrong).length > 0) {
      const form = event.currentTarget;
      requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    void (step === "details" ? sendCode() : signIn());
  }

  const titles = {
    details:
      mode === "sign-in" ? "Sign in" : waiting ? "Get it without the line" : "Make a free account",
    code: "Type the code from your email",
    name: "What is your name?",
  };
  const link =
    "inline-flex min-h-11 cursor-pointer items-center text-left font-bold text-primary underline-offset-4 hover:underline disabled:opacity-60";
  const nameField = (
    <Field name="name" label="Your name" error={missing.name}>
      <Input
        className="min-h-12"
        autoComplete="name"
        maxLength={80}
        value={joining.name}
        onChange={(event) => type({ name: event.target.value })}
      />
    </Field>
  );
  const news = <NewsTick on={joining.news} onChange={(news) => type({ news })} />;

  return (
    <ToolPage title={titles[step]} trail={trail}>
      <Panel className="mx-auto max-w-[640px] overflow-hidden">
        {waiting ? (
          <div className="flex items-center gap-3.5 border-b border-border bg-tint p-4 sm:px-6">
            <div className="w-[50px] shrink-0 overflow-hidden rounded bg-white ring-1 ring-border">
              {waiting.picture}
            </div>
            <p className="min-w-0 text-[15px] leading-snug text-primary-dark">
              <b className="block break-words text-ink">{waiting.name}</b>
              {step === "details"
                ? "Waits for you here. Nothing you typed is lost."
                : "Waits for you here."}
            </p>
          </div>
        ) : null}
        <form
          method="post"
          noValidate
          onSubmit={submit}
          className="grid grid-cols-1 gap-5 p-4 pt-5 pb-6 sm:p-6"
          aria-busy={busy}
        >
          {notice && step === "details" ? (
            <p role="status" className="rounded-xl bg-tint p-4 font-semibold text-primary-dark">
              {notice}
            </p>
          ) : null}
          {trouble ? (
            <Trouble state={trouble}>
              {onBack && trouble !== "wrong" && trouble !== "over"
                ? "You can download your file now, with the small line at the bottom."
                : null}
            </Trouble>
          ) : null}
          {step === "details" ? (
            <>
              {mode === "join" ? nameField : null}
              <Field
                name="email"
                label="Email"
                error={missing.email}
                hint="We send a code to this address. You need no password."
              >
                <Input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={254}
                  className="min-h-12"
                  value={joining.email}
                  onChange={(event) => type({ email: event.target.value })}
                />
              </Field>
              {mode === "join" ? news : null}
              <Button type="submit" variant="accent" size="lg" className="w-full" disabled={busy}>
                {busy ? "Sending…" : "Send me the code"}
              </Button>
              {mode === "join" ? (
                <p className="text-sm leading-relaxed text-ink-soft">
                  Corex keeps your name, email and this choice. Your documents stay on your {device}
                  .{" "}
                  <a
                    href="/privacy"
                    target="_blank"
                    className="font-semibold text-primary underline underline-offset-4"
                  >
                    Privacy<span className="sr-only"> (opens a new tab)</span>
                  </a>
                </p>
              ) : null}
              <button
                type="button"
                className={cn(link, "-my-2 justify-self-start")}
                onClick={() => {
                  setTrouble(null);
                  setMissing({});
                  onMode(mode === "join" ? "sign-in" : "join");
                }}
              >
                {mode === "join"
                  ? "Already have an account? Sign in"
                  : "No account yet? Make a free one"}
              </button>
            </>
          ) : step === "code" ? (
            <>
              <p className="text-[17px] leading-relaxed">
                We sent 6 numbers to <b className="break-words">{joining.email.trim()}</b>. They
                work for 10 minutes.
              </p>
              <Field name="code" label="Code" error={missing.code}>
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  value={code}
                  onChange={(event) => {
                    setMissing({});
                    setCode(event.target.value.replace(/[^\d ]/g, ""));
                  }}
                  className="min-h-[72px] rounded-xl text-center font-display text-[36px] font-extrabold tracking-[0.12em] tabular-nums"
                />
              </Field>
              <Button type="submit" variant="accent" size="lg" className="w-full" disabled={busy}>
                {busy ? "One moment…" : "Continue"}
              </Button>
              <div className="border-t border-border pt-4">
                <p className="font-semibold">No email?</p>
                <NewCode
                  sentAt={joining.sentAt}
                  busy={busy}
                  className={link}
                  onAsk={() => void sendCode()}
                />
                <button
                  type="button"
                  className={link}
                  onClick={() => {
                    setTrouble(null);
                    type({ sentAt: 0 });
                  }}
                >
                  Use another email address
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-[17px] leading-relaxed">
                <b className="break-words">{joining.email.trim()}</b> has no account yet. Type your
                name, and it is made.
              </p>
              {nameField}
              {news}
              <Button type="submit" variant="accent" size="lg" className="w-full" disabled={busy}>
                {busy ? "One moment…" : "Make my account"}
              </Button>
            </>
          )}
        </form>
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 border-t border-border px-4 font-bold text-primary hover:bg-tint"
          >
            <ArrowLeft className="size-[18px]" aria-hidden="true" />
            Download with the line instead
          </button>
        ) : null}
      </Panel>
    </ToolPage>
  );
}
