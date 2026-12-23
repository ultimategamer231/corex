"use client";

import { whatsappLink } from "@corex/core/phone";
import type { FormState } from "@corex/product/form-state";
import { Alert } from "@corex/ui/components/alert";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { MessageCircle, MessageCircleHeart, Smartphone } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { logMessage, textGuest } from "@/app/(app)/messages/actions";

export type ReadyMessage = {
  guestId: string;
  name: string;
  /** Country code and digits, as WhatsApp wants it. */
  number: string;
  kind: string;
  rewardId: string;
  reason: string;
  text: string;
};

/** The messages written for the owner, one press each. */
export function MessageList({
  messages,
  sms,
  demo,
}: {
  messages: ReadyMessage[];
  /** An SMS account is connected. */
  sms: boolean;
  /** The demo shows the message and opens nothing: its numbers could belong to someone. */
  demo: boolean;
}) {
  const [result, setResult] = useState<FormState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const run = (m: ReadyMessage, action: (data: FormData) => Promise<FormState>, status = "") => {
    const data = new FormData();
    data.set("guest_id", m.guestId);
    data.set("kind", m.kind);
    data.set("reward_id", m.rewardId);
    data.set("body", m.text);
    data.set("status", status);
    setBusy(m.guestId);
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
      {messages.length === 0 ? (
        <EmptyState
          icon={<MessageCircleHeart />}
          title="Nobody to write to right now"
          description="Guests appear here when a reward is ready, before their birthday month, or after three weeks away."
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {messages.map((m) => (
            <li
              key={m.guestId}
              className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4 md:p-5"
            >
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex min-w-0 flex-1 basis-52 items-center gap-3">
                  <Initials name={m.name} />
                  <div className="min-w-0">
                    <Link
                      href={`/guests/${m.guestId}`}
                      className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {m.name}
                    </Link>
                    <p className="-mt-2 text-sm text-muted">{m.reason}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="ghost"
                    disabled={busy === m.guestId}
                    onClick={() => run(m, logMessage, "skipped")}
                  >
                    Skip<span className="sr-only"> {m.name}</span>
                  </Button>
                  {sms ? (
                    <Button
                      variant="secondary"
                      disabled={busy === m.guestId}
                      onClick={() => run(m, textGuest)}
                    >
                      <Smartphone aria-hidden="true" />
                      Send SMS<span className="sr-only"> to {m.name}</span>
                    </Button>
                  ) : null}
                  {demo ? (
                    <Button
                      disabled={busy === m.guestId}
                      onClick={() => run(m, logMessage, "sent")}
                    >
                      <MessageCircle aria-hidden="true" />
                      Open in WhatsApp<span className="sr-only"> for {m.name}</span>
                    </Button>
                  ) : (
                    <a
                      href={whatsappLink(m.number, m.text)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={buttonVariants()}
                      onClick={() => run(m, logMessage, "sent")}
                    >
                      <MessageCircle aria-hidden="true" />
                      Open in WhatsApp<span className="sr-only"> for {m.name}</span>
                    </a>
                  )}
                </div>
              </div>
              <p className="rounded-xl bg-surface-muted px-4 py-3 text-[15px] break-words whitespace-pre-line text-ink-soft">
                {m.text}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
