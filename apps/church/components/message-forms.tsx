import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import type * as React from "react";
import { saveBroadcast, saveText } from "@/app/(app)/messages/actions";
import { FormField } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { Tick } from "@/components/tick";
import { BROADCAST_WORDS, KIND, type TextKind } from "@/lib/messages";

const WORD: Record<string, string> = {
  name: "their first name",
  church: "your church",
  day: "the day they came",
  event: "the event",
  when: "the day, hour and place",
  campaign: "what they promised for",
  left: "what is left",
};
const wordsHint = (words: readonly string[]) =>
  `Filled in for each person: ${words.map((w) => `[${w}] ${WORD[w] ?? ""}`.trim()).join(", ")}.`;

/** The words of a message Corex prepares, and whether it does. */
export function TextDialog({
  kind,
  body,
  active,
  trigger,
}: {
  kind: TextKind;
  body: string | null;
  active: boolean;
  trigger: React.ReactNode;
}) {
  return (
    <FormDialog
      trigger={trigger}
      size="sm"
      title={KIND[kind].label}
      description={`${KIND[kind].when}. These words are for everybody on the list.`}
      action={saveText}
    >
      <input type="hidden" name="kind" value={kind} />
      <FormField name="body" label="The message" hint={wordsHint(KIND[kind].words)} required>
        <Textarea rows={6} defaultValue={body ?? KIND[kind].text} maxLength={600} />
      </FormField>
      <Tick name="active" label="Prepare this list" defaultChecked={active} />
    </FormDialog>
  );
}

/** What somebody writes themselves; who gets it cannot change afterwards. */
export function BroadcastFields({
  id,
  name,
  body,
  departments,
}: {
  id: string;
  name?: string;
  body?: string;
  /** Only for a new one. */
  departments?: { id: string; name: string }[];
}) {
  return (
    <>
      <input type="hidden" name="id" value={id} />
      {departments ? <input type="hidden" name="is_new" value="on" /> : null}
      <FormField
        name="name"
        label="Short name"
        hint="Only you see it. For example Clean-up day"
        required
      >
        <Input defaultValue={name} maxLength={60} autoComplete="off" />
      </FormField>
      {departments ? (
        <FormField name="department" label="Who gets it">
          <Select defaultValue="">
            <option value="">All members</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        </FormField>
      ) : null}
      <FormField name="body" label="The message" hint={wordsHint(BROADCAST_WORDS)} required>
        <Textarea rows={6} defaultValue={body} maxLength={600} />
      </FormField>
    </>
  );
}

export function BroadcastDialog({ id, name, body }: { id: string; name: string; body: string }) {
  return (
    <FormDialog
      trigger="Edit"
      size="sm"
      title="Edit the message"
      description="For the people still on the list. What was sent stays as it was."
      action={saveBroadcast}
    >
      <BroadcastFields id={id} name={name} body={body} />
    </FormDialog>
  );
}
