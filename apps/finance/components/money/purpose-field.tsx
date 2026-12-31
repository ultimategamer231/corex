"use client";

import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { useId, useState } from "react";
import { useFormResult } from "@/components/action-form";
import { words } from "@/words";

const W = words.grants.warning;

/**
 * Only there after the database said that this would use money with another purpose (FIN-59). The Owner
 * writes down why and saves again; everybody else reads what they can do.
 */
export function PurposeField() {
  const id = useId();
  const { fieldErrors } = useFormResult();
  const [said, setSaid] = useState<{ text: string; owner: boolean } | null>(null);
  const text = fieldErrors?.purpose_reason ?? fieldErrors?.purpose;
  // It stays while the reason is typed and saved.
  if (text && text !== said?.text) setSaid({ text, owner: !fieldErrors?.purpose });
  if (!said) return null;
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-lg border border-border-strong bg-warning-subtle p-4 sm:col-span-2"
    >
      <div>
        <p className="font-semibold text-warning">{W.title}</p>
        <p className="mt-0.5">{said.text}</p>
      </div>
      {said.owner ? (
        <div className="flex flex-col gap-1.5">
          <p className="mb-1">{W.owner}</p>
          <Label htmlFor={id}>{W.reason}</Label>
          <Input
            id={id}
            name="purpose_reason"
            required
            minLength={3}
            maxLength={500}
            autoComplete="off"
          />
        </div>
      ) : null}
    </div>
  );
}
