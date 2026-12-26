"use client";

import { whatsappLink } from "@corex/core/phone";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import type { FormState } from "@corex/product/form-state";
import { Alert } from "@corex/ui/components/alert";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { Field } from "@corex/ui/components/field";
import { toast } from "@corex/ui/components/sonner";
import { Textarea } from "@corex/ui/components/textarea";
import { Check, Send, Smartphone } from "lucide-react";
import { useState, useTransition } from "react";
import { logMessage, sendSms, stopMessages } from "@/app/(app)/messages/actions";
import { type MessageKind, roomIn } from "@/lib/messages";

export type PanelMessage = {
  kind: MessageKind;
  ref: string;
  name: string;
  guest: string | null;
  number: string;
  text: string;
};

/** The words for one guest, to read, to change and to send (HOT-19). */
export function MessagePanel({
  message: m,
  channels,
  rooms,
  demo,
  hand = false,
  onDone,
}: {
  message: PanelMessage;
  channels: { whatsapp: boolean; sms: boolean };
  /** Room numbers, which no message says. */
  rooms: string[];
  /** The demo opens nothing: its numbers could belong to somebody. */
  demo: boolean;
  /** Not from the list, so there is nothing to skip. */
  hand?: boolean;
  onDone?: () => void;
}) {
  const [text, setText] = useState(m.text);
  const [opened, setOpened] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const room = roomIn(text, rooms);
  const wrong = room
    ? "Leave the room number out. Somebody else can read the message."
    : text.trim() === ""
      ? "Write the message"
      : undefined;

  const run = (action: (data: FormData) => Promise<FormState>, status = "sent") => {
    const data = new FormData();
    data.set("kind", m.kind);
    data.set("ref", m.ref);
    data.set("body", text);
    data.set("status", status);
    if (hand) data.set("hand", "on");
    setError(null);
    startTransition(async () => {
      const answer = await action(data).catch((): FormState => ({
        status: "error",
        message: "No internet. Try again.",
      }));
      if (answer.status !== "success") {
        setError(answer.message ?? "That did not work. Try again.");
        return;
      }
      if (answer.message) toast.success(answer.message);
      onDone?.();
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <Field
        name="message"
        label="Message"
        hint={
          demo
            ? "In the demo the words stay as they are"
            : "You can change the words for this guest"
        }
        error={wrong}
      >
        <Textarea
          rows={9}
          maxLength={1200}
          value={text}
          readOnly={demo}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {opened && demo ? (
        <Alert tone="info">
          In your own system, WhatsApp opens now with this message. The demo sends nothing.
        </Alert>
      ) : null}
      <div className="flex flex-col gap-2">
        {channels.whatsapp ? (
          <>
            {demo || wrong ? (
              <Button
                variant={opened ? "secondary" : "accent"}
                disabled={wrong !== undefined}
                onClick={() => setOpened(true)}
              >
                <Send aria-hidden="true" />
                Open in WhatsApp
              </Button>
            ) : (
              <a
                href={whatsappLink(m.number, text)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpened(true)}
                className={buttonVariants({ variant: opened ? "secondary" : "accent" })}
              >
                <Send aria-hidden="true" />
                Open in WhatsApp
              </a>
            )}
            <Button
              variant={opened ? "accent" : "secondary"}
              disabled={busy || wrong !== undefined}
              onClick={() => run(logMessage)}
            >
              <Check aria-hidden="true" />I sent it
            </Button>
          </>
        ) : null}
        {channels.sms ? (
          <Button
            variant={channels.whatsapp ? "secondary" : "accent"}
            disabled={busy || wrong !== undefined}
            onClick={() => run(sendSms)}
          >
            <Smartphone aria-hidden="true" />
            Send as SMS
          </Button>
        ) : null}
      </div>
      {hand ? null : (
        <div className="flex flex-wrap justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || wrong !== undefined}
            onClick={() => run(logMessage, "skipped")}
          >
            Skip this message
          </Button>
          {m.guest ? (
            <ConfirmAction
              action={stopMessages}
              fields={{ guest: m.guest }}
              triggerVariant="ghost"
              triggerLabel="No more messages"
              title={`No more messages for ${m.name}?`}
              description="The guest asked for it. You can change it on the page of the guest."
              confirmLabel="No more messages"
              variant="primary"
            />
          ) : null}
        </div>
      )}
      <p className="text-sm text-ink-soft">
        Never in a message: ID numbers, other guests, or the room number.
      </p>
    </div>
  );
}
