"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { useState } from "react";
import { FormField } from "@/components/action-form";

/** What is wrong and where; a place is asked for only when it is not a room. */
export function ProblemFields({
  rooms,
  room = "",
}: {
  rooms: { id: string; number: string }[];
  /** The room somebody is looking at. */
  room?: string;
}) {
  const [id] = useState(() => crypto.randomUUID());
  const [where, setWhere] = useState(room);
  return (
    <>
      <input type="hidden" name="id" value={id} />
      {room ? (
        <input type="hidden" name="room" value={room} />
      ) : (
        <FormField name="room" label="Where?">
          <Select value={where} onChange={(e) => setWhere(e.target.value)}>
            <option value="">Not in a room</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                Room {r.number}
              </option>
            ))}
          </Select>
        </FormField>
      )}
      {where === "" ? (
        <FormField name="place" label="Which place?" required>
          <Input placeholder="For example: generator, stairs" maxLength={80} />
        </FormField>
      ) : null}
      <FormField name="what" label="What is wrong?" required>
        <Textarea rows={3} maxLength={300} placeholder="For example: the tap drips" />
      </FormField>
    </>
  );
}
