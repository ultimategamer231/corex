"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { giveBack } from "@/app/(app)/found/actions";
import { FormField } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";

/** Who got it back: one of the last guests of the room, or a name. */
export function GiveBack({
  id,
  what,
  owners,
}: {
  id: string;
  what: string;
  owners: { id: string; name: string }[];
}) {
  const [guest, setGuest] = useState(owners[0]?.id ?? "");
  return (
    <FormDialog
      variant="primary"
      size="sm"
      trigger={
        <>
          Give back<span className="sr-only"> {what}</span>
        </>
      }
      title="Who gets it back?"
      description={what}
      action={giveBack}
      submit="It is given back"
    >
      <input type="hidden" name="id" value={id} />
      {owners.length > 0 ? (
        <FormField name="guest" label="Guest" hint="The last guests of this room">
          <Select value={guest} onChange={(e) => setGuest(e.target.value)}>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
            <option value="">Somebody else</option>
          </Select>
        </FormField>
      ) : null}
      {guest === "" ? (
        <FormField name="name" label="Name" required>
          <Input maxLength={120} autoComplete="off" />
        </FormField>
      ) : null}
      <FormField name="note" label="Note" hint="For example who came for it">
        <Input maxLength={300} autoComplete="off" />
      </FormField>
    </FormDialog>
  );
}
