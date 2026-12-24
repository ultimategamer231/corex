"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { Send } from "lucide-react";
import { useState } from "react";
import { sendResult } from "@/app/(app)/lab/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import {
  type FieldRow,
  FLAG_TEXT,
  flagOf,
  isNumber,
  normalRange,
  type Person,
  rangeText,
} from "@/lib/lab";

type Props = {
  requestId: string;
  fields: FieldRow[];
  person: Person;
  askedAt: string;
  doctor: string;
  maxMb: number;
  /** A correction starts from the version that was sent, by the name of each row. */
  sent?: { version: number; values: Record<string, string>; note: string | null };
};

/** Where the lab writes what was found. Under each number: what is normal for this patient. */
export function ResultForm({ requestId, fields, person, askedAt, doctor, maxMb, sent }: Props) {
  const wide = fields.length < 2;
  return (
    <ActionForm
      action={sendResult}
      resetOnSuccess={false}
      aria-label={sent ? "Correct the result" : "Result"}
    >
      <input type="hidden" name="request_id" value={requestId} />
      <input type="hidden" name="after_version" value={sent?.version ?? 0} />
      <div className={cn("grid gap-4", !wide && "sm:grid-cols-2")}>
        {fields.length === 0 ? (
          <FormField name="v_result" label="Result" required>
            <Textarea rows={3} defaultValue={sent?.values.Result ?? ""} />
          </FormField>
        ) : (
          fields.map((f) => (
            <Value
              key={f.id}
              field={f}
              person={person}
              askedAt={askedAt}
              start={sent?.values[f.name] ?? ""}
            />
          ))
        )}
      </div>
      <FormField name="note" label="Note for the doctor">
        <Textarea rows={2} defaultValue={sent?.note ?? ""} />
      </FormField>
      <FormField name="file" label="Photo or PDF" hint={`PDF, JPG or PNG, up to ${maxMb} MB.`}>
        <Input type="file" accept="application/pdf,image/jpeg,image/png" />
      </FormField>
      {sent ? (
        <FormField name="reason" label="What was wrong" required>
          <Input autoComplete="off" />
        </FormField>
      ) : null}
      <SubmitButton variant={sent ? "primary" : "accent"} pendingLabel="Sending...">
        <Send aria-hidden="true" />
        {sent ? "Send the correction" : `Send to ${doctor}`}
      </SubmitButton>
      <p className="text-sm text-muted">
        A sent result is not changed. A correction is added next to it.
      </p>
    </ActionForm>
  );
}

function Value({
  field,
  person,
  askedAt,
  start,
}: {
  field: FieldRow;
  person: Person;
  askedAt: string;
  start: string;
}) {
  const [value, setValue] = useState(start);
  const range = normalRange(field, person, askedAt);
  const flag = flagOf(field, value, range);
  const out = flag && flag !== "normal" ? FLAG_TEXT[flag] : null;
  const normal =
    field.kind === "number"
      ? rangeText(range)
      : field.normal_choice
        ? `Normal ${field.normal_choice.toLowerCase()}`
        : null;
  const unfinished = field.kind === "number" && value.trim() !== "" && !isNumber(value);
  const hint = unfinished
    ? "Use a number, such as 10.8"
    : normal || out
      ? [normal, out].filter(Boolean).join(". ")
      : undefined;
  const props = {
    value,
    onChange: (e: { target: { value: string } }) => setValue(e.target.value),
    // Not by color alone: the words under the box say it too.
    className: cn((out ?? unfinished) && "border-warning"),
  };
  return (
    <FormField
      name={`v_${field.id}`}
      label={field.unit ? `${field.name} (${field.unit})` : field.name}
      hint={hint}
    >
      {field.kind === "choice" ? (
        <Select {...props}>
          <option value="">Choose</option>
          {(field.choices ?? []).map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      ) : (
        <Input
          {...props}
          autoComplete="off"
          inputMode={field.kind === "number" ? "decimal" : undefined}
        />
      )}
    </FormField>
  );
}
