"use client";

import { useEffect, useState, useTransition } from "react";

/** What is still open with somebody, so nobody writes the next one without knowing it. */
export function ContactNow({
  contact,
  ask,
}: {
  contact: string;
  ask: (contact: string) => Promise<string[]>;
}) {
  const [now, setNow] = useState<{ contact: string; says: string[] }>({ contact: "", says: [] });
  const [, start] = useTransition();
  useEffect(() => {
    if (!contact || contact === "new") return;
    let left = false;
    start(async () => {
      // Without internet the form still works; only this hint is missing.
      const says = await ask(contact).catch(() => []);
      if (!left) setNow({ contact, says });
    });
    return () => {
      left = true;
    };
  }, [contact, ask]);
  if (now.contact !== contact || now.says.length === 0) return null;
  return (
    <p role="status" className="mt-2 text-sm text-ink-soft">
      {now.says.join(" ")}
    </p>
  );
}
