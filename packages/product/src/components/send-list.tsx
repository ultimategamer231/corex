"use client";

import { whatsappLink } from "@corex/core/phone";
import { Alert } from "@corex/ui/components/alert";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { Initials } from "@corex/ui/components/initials";
import { MessageCircle, Smartphone } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { useState, useTransition } from "react";
import type { FormState } from "../form-state";

export type SendItem = {
  /** Different for every line of the list. */
  key: string;
  name: string;
  /** The person's own page, where there is one. */
  href?: string;
  /** Country code and digits, as WhatsApp wants it. */
  number: string;
  /** Why this person is on the list. */
  reason: string;
  text: string;
  /** Sent to the actions, together with `body` and `status`. */
  fields: Record<string, string>;
};

type Action = (data: FormData) => Promise<FormState>;

/** Messages written for the user, one press each (LOY-09, CHU-17). */
export function SendList({
  items,
  log,
  text,
  stop,
  whatsapp = true,
  demo,
  showText = false,
  empty,
}: {
  items: SendItem[];
  /** Notes "sent" (opened in WhatsApp) or "skipped". */
  log: Action;
  /** Sends a text message; only when an SMS account is connected. */
  text?: Action;
  /** Notes that this person wants no messages. */
  stop?: Action;
  /** Off when the client sends text messages only. */
  whatsapp?: boolean;
  /** The demo shows the message and opens nothing: its numbers could belong to someone. */
  demo: boolean;
  /** Shows the whole message under each name. */
  showText?: boolean;
  empty: React.ReactNode;
}) {
  const [result, setResult] = useState<FormState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const run = (m: SendItem, action: Action, status = "") => {
    const data = new FormData();
    for (const [name, value] of Object.entries(m.fields)) data.set(name, value);
    data.set("body", m.text);
    data.set("status", status);
    setBusy(m.key);
    startTransition(async () => {
      try {
        const answer = await action(data);
        setResult(
          demo && status === "sent" && answer.status === "success"
            ? {
                status: "success",
                message: `In your own system, WhatsApp opens now with this message to ${m.name}. The demo sends nothing.`,
              }
            : answer,
        );
      } catch {
        setResult({ status: "error", message: "No connection. Try again." });
      } finally {
        setBusy(null);
      }
    });
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div role="status" className="empty:-mb-4">
        {result?.message ? (
          <Alert tone={result.status === "error" ? "danger" : "success"}>{result.message}</Alert>
        ) : null}
      </div>
      {items.length === 0 ? (
        empty
      ) : (
        <ul className={showText ? "flex flex-col gap-4" : "divide-y divide-border-subtle"}>
          {items.map((m) => (
            <li
              key={m.key}
              className={
                showText
                  ? "flex flex-col gap-3 rounded-xl border border-border bg-background p-4 md:p-5"
                  : "py-3"
              }
            >
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex min-w-0 flex-1 basis-52 items-center gap-3">
                  <Initials name={m.name} />
                  <div className="min-w-0">
                    {m.href ? (
                      <Link
                        href={m.href}
                        className="inline-flex min-h-11 items-center py-2 font-semibold text-primary underline-offset-4 hover:underline"
                      >
                        {m.name}
                      </Link>
                    ) : (
                      <p className="flex min-h-11 items-center font-semibold">{m.name}</p>
                    )}
                    <p className="-mt-2 text-sm text-muted">{m.reason}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {stop ? (
                    <Button variant="ghost" disabled={busy === m.key} onClick={() => run(m, stop)}>
                      Asked to stop<span className="sr-only">: {m.name}</span>
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    disabled={busy === m.key}
                    onClick={() => run(m, log, "skipped")}
                  >
                    Skip<span className="sr-only"> {m.name}</span>
                  </Button>
                  {text ? (
                    <Button
                      variant="secondary"
                      disabled={busy === m.key}
                      onClick={() => run(m, text)}
                    >
                      <Smartphone aria-hidden="true" />
                      Send SMS<span className="sr-only"> to {m.name}</span>
                    </Button>
                  ) : null}
                  {!whatsapp ? null : demo ? (
                    <Button
                      variant={showText ? "primary" : "secondary"}
                      disabled={busy === m.key}
                      onClick={() => run(m, log, "sent")}
                    >
                      <MessageCircle aria-hidden="true" />
                      Open in WhatsApp<span className="sr-only"> for {m.name}</span>
                    </Button>
                  ) : (
                    <a
                      href={whatsappLink(m.number, m.text)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={buttonVariants({ variant: showText ? "primary" : "secondary" })}
                      onClick={() => run(m, log, "sent")}
                    >
                      <MessageCircle aria-hidden="true" />
                      Open in WhatsApp<span className="sr-only"> for {m.name}</span>
                    </a>
                  )}
                </div>
              </div>
              {showText ? (
                <p className="rounded-xl bg-surface-muted px-4 py-3 text-[15px] break-words whitespace-pre-line text-ink-soft">
                  {m.text}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
