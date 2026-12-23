"use client";

import { Button, type ButtonProps, buttonVariants } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { Label } from "@corex/ui/components/label";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { FlaskConical, MessageCircle } from "lucide-react";
import { useId, useState } from "react";
import { type ParentMessage, whatsappLink } from "@/lib/whatsapp";

/**
 * Writes to a parent on WhatsApp: pick a message, change the words, and WhatsApp opens
 * with it. The demo only shows the message.
 */
export function MessageParent({
  name,
  detail,
  number,
  messages,
  demo,
  label = "Message parent",
  variant = "primary",
}: {
  /** The parent's name. */
  name: string;
  /** For example "Kebeh's mother, 0770 111 222". */
  detail: string;
  /** From `whatsappNumber`. */
  number: string;
  messages: ParentMessage[];
  demo: boolean;
  label?: string;
  variant?: ButtonProps["variant"];
}) {
  const id = useId();
  const first = messages[0];
  const [chosen, setChosen] = useState(first?.key);
  const [text, setText] = useState(first?.text ?? "");
  const [tried, setTried] = useState(false);
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) return;
        setChosen(first?.key);
        setText(first?.text ?? "");
        setTried(false);
      }}
    >
      <DialogTrigger asChild>
        <Button variant={variant}>
          <MessageCircle aria-hidden="true" />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <div className="flex flex-col gap-1 pr-10">
          <DialogTitle className="text-xl font-bold">Message {name}</DialogTitle>
          <DialogDescription>{detail}</DialogDescription>
        </div>
        <fieldset>
          <legend className="sr-only">Kind of message</legend>
          <div className="flex flex-wrap gap-2">
            {messages.map((m) => (
              <label
                key={m.key}
                className={cn(
                  "inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold transition-colors duration-150",
                  "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary",
                  chosen === m.key
                    ? "border-primary bg-tint text-primary-dark"
                    : "border-border-strong text-ink hover:border-primary",
                )}
              >
                <input
                  type="radio"
                  name={`${id}-kind`}
                  className="sr-only"
                  checked={chosen === m.key}
                  onChange={() => {
                    setChosen(m.key);
                    setText(m.text);
                    setTried(false);
                  }}
                />
                {m.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-text`}>You can change the words</Label>
          <Textarea
            id={`${id}-text`}
            rows={6}
            maxLength={1000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        {demo ? (
          <>
            <p className="flex items-start gap-2 rounded-lg bg-surface-muted px-3 py-2.5 text-sm text-ink-soft">
              <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              In the demo this is only a preview. Nothing is sent.
            </p>
            <div role="status">
              {tried ? (
                <p className="rounded-lg bg-tint px-4 py-3 text-[15px] font-medium text-primary-dark">
                  In your own system, WhatsApp opens now with this message to {name}, ready to send.
                </p>
              ) : null}
            </div>
            <Button onClick={() => setTried(true)}>
              <MessageCircle aria-hidden="true" />
              Open in WhatsApp
            </Button>
          </>
        ) : (
          <a
            href={whatsappLink(number, text)}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants()}
          >
            <MessageCircle aria-hidden="true" />
            Open in WhatsApp
          </a>
        )}
      </DialogContent>
    </Dialog>
  );
}
