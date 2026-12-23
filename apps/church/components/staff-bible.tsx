"use client";

import { Select } from "@corex/ui/components/select";
import { CalendarPlus, MessageCircle } from "lucide-react";
import { setReading } from "@/app/(app)/events/actions";
import { saveBroadcast } from "@/app/(app)/messages/actions";
import { FormField } from "@/components/action-form";
import { Bible } from "@/components/bible";
import { BranchField } from "@/components/branch-field";
import { FormDialog } from "@/components/form-dialog";
import { BroadcastFields } from "@/components/message-forms";
import type { Branches } from "@/lib/branches";

/** The longest message (saveBroadcast). */
const MESSAGE = 600;

/** The Bible with what the office does with a passage. */
export function StaffBible({
  office,
  events,
  departments,
  branches,
  messageId,
}: {
  office: boolean;
  events: { id: string; name: string; reading: string | null }[];
  departments: { id: string; name: string }[];
  branches: Branches;
  /** For a new message; saving it leaves this page. */
  messageId: string;
}) {
  return (
    <Bible
      readings={events.flatMap((e) => (e.reading ? [{ ...e, reading: e.reading }] : []))}
      tools={
        office
          ? ({ name, words }) => (
              <>
                {events.length > 0 ? (
                  <FormDialog
                    trigger={
                      <>
                        <CalendarPlus aria-hidden="true" />
                        Add to an event
                      </>
                    }
                    variant="primary"
                    title={`Read ${name}`}
                    description="At which event? A reading that was there before is replaced."
                    action={setReading}
                  >
                    <input type="hidden" name="reading" value={name} />
                    <FormField name="event" label="Event" required>
                      <Select defaultValue="">
                        <option value="">Choose</option>
                        {events.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                            {e.reading ? ` (now ${e.reading})` : ""}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                  </FormDialog>
                ) : null}
                <FormDialog
                  trigger={
                    <>
                      <MessageCircle aria-hidden="true" />
                      Send to members
                    </>
                  }
                  title={`Send ${name}`}
                  description={
                    words.length > MESSAGE
                      ? "Too long for one message, so only its name is written. Choose fewer verses to send the words."
                      : "Corex makes the list. Nobody who asked for no messages is on it."
                  }
                  action={saveBroadcast}
                  submit="Make the list"
                >
                  <BroadcastFields
                    id={messageId}
                    name={name}
                    body={words.length > MESSAGE ? `Please read ${name} today.` : words}
                    departments={departments}
                  />
                  <BranchField branches={branches} />
                </FormDialog>
              </>
            )
          : undefined
      }
    />
  );
}
