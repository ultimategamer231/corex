"use client";

import type { FormState } from "@corex/product/form-state";
import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { toast } from "@corex/ui/components/sonner";
import { Fingerprint } from "lucide-react";
import type * as React from "react";
import { useEffect, useState } from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/card";
import { Spinner } from "@/components/spinner";
import { setOpening } from "@/lib/books/device";
import { goodWord, hasFinger, type Word } from "@/lib/books/opening";
import { wayFor } from "@/lib/books/line";
import { words } from "@/words";
import { type DeskMe } from "./desk";

const W = words.device.opening;

/** How the copy opens on this device: chosen right after the device was allowed (FIN-86). */
export function OpeningForm({
  me,
  reports,
  done,
}: {
  me: Pick<DeskMe, "id">;
  reports: boolean;
  done: () => void;
}) {
  const way: Word = wayFor({ reports });
  const pin = way === "pin";
  const [finger, setFinger] = useState(false);
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    void hasFinger().then(setFinger, () => setFinger(false));
  }, []);
  const saved = () => {
    toast.success(W.saved);
    done();
  };
  async function askFinger() {
    if (asking) return;
    setAsking(true);
    // Closing the question of the phone is a no as well.
    const works = await setOpening(me.id, "finger", "", words.app.name).catch(() => false);
    setAsking(false);
    setRefused(!works);
    if (works) saved();
  }
  return (
    <Card aria-labelledby="opening-title" className="max-w-2xl p-4 sm:p-6">
      <h2 id="opening-title" className="font-display text-[19px] font-bold">
        {W.title}
      </h2>
      <p className="mt-1 text-muted">{W.why}</p>
      {finger ? (
        <div className="mt-5">
          <Button
            variant="accent"
            size="lg"
            className="max-sm:w-full"
            aria-disabled={asking}
            onClick={() => void askFinger()}
          >
            {asking ? <Spinner /> : <Fingerprint aria-hidden="true" />}
            {W.finger}
          </Button>
          <p role="status" className="mt-2 text-[15px] text-ink-soft empty:hidden">
            {refused ? (pin ? W.fingerNotPin : W.fingerNot) : ""}
          </p>
          <p className="mt-4 text-[15px] font-medium text-muted">{W.or}</p>
        </div>
      ) : null}
      <ActionForm
        className="mt-4"
        aria-label={W.title}
        action={async (_previous, form): Promise<FormState> => {
          const text = (name: string) => {
            const value = form.get(name);
            return typeof value === "string" ? value : "";
          };
          const word = text("word");
          if (!goodWord(way, word))
            return {
              status: "error",
              message: "",
              fieldErrors: { word: pin ? W.pinWeak : W.passwordShort },
            };
          if (word !== text("again"))
            return { status: "error", message: "", fieldErrors: { again: W.notSame } };
          if (!(await setOpening(me.id, way, word, words.app.name)))
            return { status: "error", message: W.notNow };
          saved();
          return { status: "success" };
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            name="word"
            label={pin ? W.pin : W.password}
            hint={pin ? W.pinHint : W.passwordHint}
            required
          >
            <WordInput pin={pin} />
          </FormField>
          <FormField name="again" label={W.again} required>
            <WordInput pin={pin} />
          </FormField>
        </div>
        <div>
          <SubmitButton variant={finger ? "secondary" : "accent"}>{W.save}</SubmitButton>
        </div>
      </ActionForm>
    </Card>
  );
}

export function WordInput({
  pin,
  known = false,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type"> & { pin: boolean; known?: boolean }) {
  return (
    <Input
      type="password"
      autoComplete={known ? "current-password" : "new-password"}
      maxLength={pin ? 6 : 200}
      {...(pin ? { inputMode: "numeric" as const, pattern: "[0-9]*" } : {})}
      {...props}
    />
  );
}
