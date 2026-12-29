"use client";

import { Button } from "@corex/ui/components/button";
import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { Sheet, SheetClose } from "@corex/ui/components/sheet";
import { LogOut, Trash2 } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { BottomSheet } from "@/components/bottom-sheet";
import { Panel, ToolPage } from "@/components/tool-page";
import { day, keeps } from "@/content/account";
import {
  type AnswerState,
  askServer,
  keepPerson,
  type Person,
  signOutHere,
  useAccount,
} from "@/lib/account";
import { useDeviceWord } from "@/lib/device";
import { useStep } from "@/lib/use-step";
import { Join } from "./join";
import { NewCode, NewsTick, Trouble } from "./parts";

const trail = [{ name: "Your account" }];

/** Signing in, and everything Corex keeps about a person: to see, change and delete (ACC-05). */
export function AccountPage() {
  const person = useAccount();
  const [mode, setMode] = useStep(["sign-in", "join"] as const);
  const [notice, setNotice] = useState<string>();
  if (person === undefined)
    return (
      <ToolPage title="Your account" trail={trail}>
        <Panel className="mx-auto flex min-h-64 max-w-[640px] items-center justify-center p-8">
          <p role="status" className="text-ink-soft">
            One moment…
          </p>
        </Panel>
      </ToolPage>
    );
  if (person === null)
    return (
      <Join
        mode={mode}
        onMode={(next) => setMode(next, true)}
        tool={null}
        notice={notice}
        trail={trail}
        onDone={() => {
          setNotice(undefined);
          setMode("sign-in", true);
          window.scrollTo({ top: 0, behavior: "instant" });
          requestAnimationFrame(() =>
            document.getElementById("title")?.focus({ preventScroll: true }),
          );
        }}
      />
    );
  return <Account key={person.since} person={person} onGone={setNotice} />;
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-border p-4 py-5 sm:p-6">
      <h2 className="text-xl font-extrabold tracking-[-0.02em]">{title}</h2>
      {children}
    </section>
  );
}

function Account({ person, onGone }: { person: Person; onGone: (notice: string) => void }) {
  const device = useDeviceWord();
  const [name, setName] = useState(person.name);
  const [email, setEmail] = useState(person.email);
  const [news, setNews] = useState(person.news);
  /** The new address that got a code. */
  const [proving, setProving] = useState<{ email: string; sentAt: number } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [trouble, setTrouble] = useState<AnswerState | null>(null);
  const [missing, setMissing] = useState<{ name?: string; email?: string; code?: string }>({});
  const [deleting, setDeleting] = useState(false);

  // News from the server, such as a "no" given on another phone, goes into every box that was
  // not touched here.
  const [base, setBase] = useState(person);
  if (person !== base) {
    setBase(person);
    if (name === base.name) setName(person.name);
    if (email === base.email) setEmail(person.email);
    if (news === base.news) setNews(person.news);
  }

  const typed = () => {
    setSaved(false);
    setMissing({});
  };
  /** The server says that this phone is signed out, for example after a delete elsewhere. */
  const gone = () => {
    onGone("You are signed out on this " + device + ". Sign in again to see your account.");
    keepPerson(null);
  };

  async function sendCode(address: string) {
    const { state } = await askServer("code", { email: address });
    if (state === "sent" || state === "wait") {
      setEmail(address);
      setProving({ email: address, sentAt: Date.now() });
      setCode("");
    } else setTrouble(state);
  }

  async function save() {
    setBusy(true);
    setTrouble(null);
    setSaved(false);
    const address = email.trim().toLowerCase();
    // Only an answer that was changed here is sent: this phone may not know the newest one.
    let answer = await askServer("change", { name, ...(news === base.news ? {} : { news }) });
    if (answer.state === "in" && proving)
      answer = await askServer("change-email", { email: proving.email, code });
    if (answer.state === "in" && answer.person) {
      keepPerson(answer.person);
      if (!proving && address !== answer.person.email) await sendCode(address);
      else {
        setEmail(answer.person.email);
        setProving(null);
        setCode("");
        setSaved(true);
      }
    } else if (answer.state === "out") gone();
    else setTrouble(answer.state);
    setBusy(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const wrong: typeof missing = {};
    if (!name.trim()) wrong.name = "Type your name.";
    if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]{2,}$/.test(email.trim()))
      wrong.email = "Type your whole email address, such as mary@example.com.";
    if (proving && code.replace(/\D/g, "").length !== 6)
      wrong.code = "Type the 6 numbers from the email.";
    setMissing(wrong);
    if (Object.keys(wrong).length === 0) void save();
  }

  async function remove() {
    setBusy(true);
    setTrouble(null);
    const { state } = await askServer("delete");
    setBusy(false);
    setDeleting(false);
    if (state === "deleted") {
      onGone("Your account is deleted. Corex keeps nothing about you any more.");
      keepPerson(null);
    } else if (state === "out") gone();
    else setTrouble(state);
  }

  return (
    <ToolPage title="Your account" trail={trail}>
      <Panel className="mx-auto max-w-[640px] overflow-hidden">
        <form
          method="post"
          noValidate
          onSubmit={submit}
          aria-busy={busy}
          className="grid grid-cols-1 gap-5 p-4 pt-5 pb-6 sm:p-6"
        >
          {trouble ? <Trouble state={trouble} /> : null}
          <Field name="name" label="Name" error={missing.name}>
            <Input
              className="min-h-12"
              autoComplete="name"
              maxLength={80}
              value={name}
              onChange={(event) => {
                typed();
                setName(event.target.value);
              }}
            />
          </Field>
          <Field
            name="email"
            label="Email"
            error={missing.email}
            hint={proving ? null : "A new address gets a code first."}
          >
            <Input
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              className="min-h-12"
              value={email}
              onChange={(event) => {
                typed();
                setProving(null);
                setEmail(event.target.value);
              }}
            />
          </Field>
          {proving ? (
            <div>
              <Field
                name="code"
                label="Code"
                error={missing.code}
                hint={`We sent 6 numbers to ${proving.email}. They work for 10 minutes. Your old address stays until you type them.`}
              >
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  value={code}
                  onChange={(event) => {
                    typed();
                    setCode(event.target.value.replace(/[^\d ]/g, ""));
                  }}
                  className="min-h-14 text-center font-display text-2xl font-extrabold tracking-[0.12em] tabular-nums"
                />
              </Field>
              <div className="mt-2">
                <NewCode
                  sentAt={proving.sentAt}
                  busy={busy}
                  className="inline-flex min-h-11 cursor-pointer items-center font-bold text-primary underline-offset-4 hover:underline disabled:opacity-60"
                  onAsk={() => {
                    setBusy(true);
                    setTrouble(null);
                    void sendCode(proving.email).then(() => setBusy(false));
                  }}
                />
              </div>
            </div>
          ) : null}
          <NewsTick
            on={news}
            onChange={(on) => {
              typed();
              setNews(on);
            }}
          >
            {person.news
              ? `You said yes on ${day(person.newsAt)}. Take the tick away to stop.`
              : "Now and then, by email. You can stop at any time."}
          </NewsTick>
          <div>
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? "One moment…" : proving ? "Use the new address" : "Save changes"}
            </Button>
            <p role="status" className="font-semibold text-primary not-empty:mt-3">
              {saved ? "Saved." : null}
            </p>
          </div>
        </form>

        <Part title={`This ${device}`}>
          <p className="mt-1 text-[15px] leading-relaxed text-ink-soft">
            {person.shared
              ? "You are signed in until the browser closes. Until then your downloads have no line."
              : `You are signed in until ${day(person.until)}. Until then your downloads have no line, also without internet.`}
          </p>
          <Button
            variant="secondary"
            size="lg"
            className="mt-3 w-full"
            onClick={() => {
              onGone("You are signed out. Your work is still on this " + device + ".");
              signOutHere();
            }}
          >
            <LogOut aria-hidden="true" />
            Sign out
          </Button>
        </Part>
        <Part title="What Corex keeps">
          <p className="mt-1 text-[15px] leading-relaxed text-ink-soft">
            {keeps} You made this account on {day(person.since)}.
          </p>
        </Part>
        <section className="border-t border-border bg-danger-subtle p-4 py-5 sm:p-6">
          <h2 className="text-xl font-extrabold tracking-[-0.02em]">Delete your account</h2>
          <p className="mt-1 text-[15px] leading-relaxed">
            We remove everything in the list above at once, for good. The documents on this {device}{" "}
            stay, and new downloads get the small line again.
          </p>
          <Button
            variant="danger"
            size="lg"
            className="mt-4 w-full"
            onClick={() => setDeleting(true)}
          >
            <Trash2 aria-hidden="true" />
            Delete my account
          </Button>
        </section>
      </Panel>
      <Sheet open={deleting} onOpenChange={setDeleting}>
        <BottomSheet title="Delete your account?">
          <p className="mt-3 leading-relaxed">
            Your name and {person.email} are removed for good, and you are signed out on every
            phone. This cannot be undone.
          </p>
          <div className="mt-5 flex flex-col gap-2.5">
            <Button variant="danger" size="lg" disabled={busy} onClick={() => void remove()}>
              <Trash2 aria-hidden="true" />
              {busy ? "One moment…" : "Delete my account"}
            </Button>
            <SheetClose asChild>
              <Button variant="ghost" size="lg">
                Keep it
              </Button>
            </SheetClose>
          </div>
        </BottomSheet>
      </Sheet>
    </ToolPage>
  );
}
