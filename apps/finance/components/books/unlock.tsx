"use client";

import { Button, buttonVariants } from "@corex/ui/components/button";
import { Fingerprint } from "lucide-react";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { LogoMark } from "@/components/logo-mark";
import { Spinner } from "@/components/spinner";
import { openCopy } from "@/lib/books/device";
import type { Person } from "@/lib/books/line";
import { words } from "@/words";
import { WordInput } from "./opening-form";

const W = words.device.unlock;
const { opening: O, links: L } = words.device;

/** One sheet in the middle of the screen, before the books are open. */
export function Front({ title, children }: { title: string; children: React.ReactNode }) {
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <main className="grid min-h-dvh place-items-center bg-surface px-4 py-10">
      <div className={`${CARD} w-full max-w-md p-6 sm:p-8`}>
        <LogoMark className="size-12" />
        <h1 className="mt-5 text-[26px] leading-tight font-bold">{title}</h1>
        <div className="mt-2 flex flex-col gap-4 text-ink-soft">{children}</div>
      </div>
    </main>
  );
}

export function SignInLink() {
  return (
    <a href="/login" className={buttonVariants({ variant: "secondary" })}>
      {L.signIn}
    </a>
  );
}

/** Opens the copy of one person without internet (FIN-86). */
export function Unlock({
  user,
  person,
  opened,
}: {
  user: string;
  person: Person;
  /** The copy is open, or it is gone after too many tries. */
  opened: () => void;
}) {
  const way = person.wrap?.way;
  const pin = way === "pin";
  const [asking, setAsking] = useState(false);
  const [wrong, setWrong] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  async function finger() {
    if (asking) return;
    setAsking(true);
    setWrong(false);
    const now = await openCopy(user).catch(() => "not-now" as const);
    setAsking(false);
    if (now === "not-now") setWrong(true);
    else opened();
  }
  return (
    <Front title={W.title}>
      <p>{W.about(person.name)}</p>
      {way === "finger" ? (
        <>
          <Button
            variant="accent"
            size="lg"
            aria-disabled={asking}
            onClick={() => void finger()}
            className="w-full"
          >
            {asking ? <Spinner /> : <Fingerprint aria-hidden="true" />}
            {W.finger}
          </Button>
          {wrong ? (
            <p role="alert" className="font-medium text-danger">
              {W.notNow}
            </p>
          ) : null}
        </>
      ) : (
        <ActionForm
          aria-label={W.title}
          action={async (_previous, form) => {
            const word = form.get("word");
            const now = await openCopy(user, typeof word === "string" ? word : "");
            if (typeof now === "object")
              return { status: "error", message: "", fieldErrors: { word: W.left(now.left) } };
            opened();
            return { status: "success" };
          }}
        >
          <FormField name="word" label={pin ? O.pin : O.password} required>
            <WordInput ref={field} pin={pin} known />
          </FormField>
          <SubmitButton variant="accent" size="lg" pendingLabel={W.opening} className="w-full">
            {W.open}
          </SubmitButton>
        </ActionForm>
      )}
      <p>
        <a
          href="/login"
          className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-[3px]"
        >
          {W.other}
        </a>
      </p>
    </Front>
  );
}
