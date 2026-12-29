"use client";

import type { Currency } from "@corex/core/money";
import { Button } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AskResult } from "@/app/(guest)/menu-actions";
import { detailLine, type MenuItem, menuPrice } from "@/lib/menu";

type Message = { id: number; from: "guest" | "assistant"; text: string; items: string[] };

/** Answers from the list come back at once; a moment of typing makes them easier to follow. */
const TYPING_MS = 700;
const PRESS =
  "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-[15px] font-semibold";

/** Names from the menu stand between double stars; everything else is plain text. */
function Words({ text }: { text: string }) {
  return text
    .split("**")
    .map((part, i) =>
      i % 2 === 1 ? <strong key={i}>{part}</strong> : <span key={i}>{part}</span>,
    );
}

/** Ask about the menu: a conversation that lives on this page only. */
export function MenuChat({
  ask,
  greeting,
  menu,
  currency,
  menuWord,
  note,
  first,
  onPhone = false,
}: {
  ask: (input: unknown) => Promise<AskResult>;
  greeting: string;
  menu: MenuItem[];
  currency: Currency;
  /** "menu", "prices": in the label of the question box. */
  menuWord: string;
  note: string;
  /** Questions to press before anything was asked. */
  first: string[];
  /** On the guest's own page the question box stays above the bottom bar. */
  onPhone?: boolean;
}) {
  const [messages, setMessages] = useState<Message[]>([
    { id: 0, from: "assistant", text: greeting, items: [] },
  ]);
  const [suggest, setSuggest] = useState(first);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const count = messages.length;

  useEffect(() => {
    if (count > 1) end.current?.scrollIntoView({ block: "end" });
  }, [count, busy]);

  const send = async (typed: string) => {
    const question = typed.trim();
    if (!question || busy) return;
    const history = [];
    for (let i = 1; i + 1 < messages.length; i += 2) {
      const [q, a] = [messages[i], messages[i + 1]];
      if (q && a) history.push({ question: q.text, answer: a.text, items: a.items });
    }
    setMessages([...messages, { id: count, from: "guest", text: question, items: [] }]);
    setText("");
    setError(null);
    setBusy(true);
    const typing = new Promise((done) => setTimeout(done, TYPING_MS));
    const result = await ask({ question, history: history.slice(-6) }).catch(() => ({
      error: "No connection. Check the internet and try again.",
    }));
    await typing;
    setBusy(false);
    if ("error" in result) {
      // The question goes back into the box, so it is not typed twice.
      setMessages(messages);
      setText(question);
      setError(result.error);
      return;
    }
    const { answer } = result;
    setMessages((now) => [
      ...now,
      { id: now.length, from: "assistant", text: answer.text, items: answer.items },
    ]);
    setSuggest(answer.suggest);
  };

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div role="log" aria-label="Conversation" className="flex flex-col gap-3">
        {messages.map((m) => (
          <div key={m.id} className="flex flex-col gap-3">
            <p
              className={cn(
                "max-w-[85%] rounded-2xl px-4 py-3 text-[15px] leading-snug break-words",
                m.from === "guest"
                  ? "self-end rounded-br-md bg-primary text-white"
                  : "self-start rounded-bl-md border border-border bg-background",
              )}
            >
              <span className="sr-only">{m.from === "guest" ? "You: " : "Answer: "}</span>
              <Words text={m.text} />
            </p>
            {m.items.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {m.items.map((id) => {
                  const item = menu.find((x) => x.id === id);
                  return item ? (
                    <li
                      key={id}
                      className="flex items-center gap-3 rounded-2xl border border-border bg-background px-4 py-3"
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-bold">{item.name}</span>
                        <span className="text-sm text-muted">{detailLine(item)}</span>
                      </span>
                      <span className="font-display font-bold text-primary-dark tabular-nums">
                        {menuPrice(item.price_minor, currency)}
                      </span>
                    </li>
                  ) : null;
                })}
              </ul>
            ) : null}
          </div>
        ))}
        {busy ? (
          <p className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-2xl rounded-bl-md border border-border bg-background px-4">
            <span className="sr-only">Writing an answer</span>
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                aria-hidden="true"
                className="size-2 rounded-full bg-muted motion-safe:animate-pulse"
                style={{ animationDelay: `${i * 180}ms` }}
              />
            ))}
          </p>
        ) : null}
      </div>
      {!busy && suggest.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {suggest.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void send(s)}
              className={cn(PRESS, "border-primary bg-background text-primary hover:bg-tint")}
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}
      <div ref={end} className={onPhone ? "scroll-mb-48" : "scroll-mb-4"} />
      <form
        method="post"
        aria-label={`Ask about the ${menuWord}`}
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
        className={cn(
          "mt-auto flex flex-col gap-1.5",
          onPhone &&
            "sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 -mb-8 border-t border-border bg-background px-4 pt-3 pb-2",
        )}
      >
        {error ? (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex items-center gap-2 rounded-full border border-border-strong bg-background py-1 pr-1 pl-5 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring">
          <label htmlFor="ask" className="sr-only">
            Ask about the {menuWord}
          </label>
          <input
            id="ask"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
            }}
            maxLength={300}
            autoComplete="off"
            enterKeyHint="send"
            placeholder={`Ask about the ${menuWord}`}
            className="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
          />
          <Button
            type="submit"
            size="icon"
            aria-label="Send"
            disabled={busy || !text.trim()}
            className="shrink-0 rounded-full"
          >
            <ArrowUp aria-hidden="true" />
          </Button>
        </div>
        <p className="text-center text-[13px] text-muted">{note}</p>
      </form>
    </div>
  );
}
