"use client";

import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { useEffect, useId, useState } from "react";
import { findMembers, type FoundMember } from "@/app/(app)/members/actions";
import { useFormResult } from "@/components/action-form";

/**
 * Finds a member by typing a name or number and sends the chosen one as `name`. The
 * results are ordinary buttons, so the keyboard and screen readers work as usual.
 */
export function MemberPicker({
  name,
  label,
  initial = null,
  onChoose,
}: {
  name: string;
  label: string;
  /** Already chosen, for example on the member's own page. */
  initial?: FoundMember | null;
  onChoose?: (member: FoundMember | null) => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ text: string; members: FoundMember[] } | null>(null);
  const [chosen, setChosen] = useState<FoundMember | null>(initial);
  const choose = (member: FoundMember | null) => {
    setChosen(member);
    onChoose?.(member);
  };
  const error = useFormResult().fieldErrors?.[name];
  const term = text.trim();

  useEffect(() => {
    if (term.length < 2) return;
    let current = true;
    const timer = setTimeout(() => {
      findMembers(term).then(
        (members) => {
          if (current) setFound({ text: term, members });
        },
        () => {
          if (current) setFound({ text: term, members: [] });
        },
      );
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [term]);

  if (chosen)
    return (
      <div className="flex flex-col gap-1.5">
        <p className="text-[15px] font-semibold">{label}</p>
        <input type="hidden" name={name} value={chosen.id} />
        <div className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-primary bg-tint px-4">
          <span className="min-w-0">
            <span className="font-semibold">{chosen.name}</span>{" "}
            <span className="text-sm text-ink-soft">{chosen.number}</span>
          </span>
          <button
            type="button"
            onClick={() => choose(null)}
            className="min-h-11 shrink-0 px-1 font-semibold text-primary underline underline-offset-4"
          >
            Change
          </button>
        </div>
      </div>
    );

  const ready = term.length >= 2 && found?.text === term;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${id}-text`}>{label}</Label>
      <Input
        id={`${id}-text`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Name or number"
        autoComplete="off"
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-status`}
      />
      <p
        id={`${id}-status`}
        role="status"
        className={error && !ready ? "text-sm font-medium text-danger" : "text-sm text-muted"}
      >
        {ready
          ? found.members.length === 0
            ? "Nobody found."
            : found.members.length === 20
              ? "The first 20. Type more to find others."
              : `${found.members.length} found.`
          : (error ?? "Type at least two letters.")}
      </p>
      {ready && found.members.length > 0 ? (
        <ul className="max-h-64 divide-y divide-border-subtle overflow-y-auto rounded-lg border border-border">
          {found.members.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => choose(m)}
                className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left hover:bg-surface focus-visible:-outline-offset-2"
              >
                <span className="font-semibold">{m.name}</span>
                <span className="shrink-0 text-sm text-ink-soft">{m.number}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
