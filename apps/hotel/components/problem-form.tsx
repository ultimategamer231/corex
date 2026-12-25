"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { useState } from "react";
import { FormField } from "@/components/action-form";

const WORDS = {
  problem: { what: "What is wrong?", example: "the tap drips", places: "generator, stairs" },
  found: { what: "What did you find?", example: "a black phone charger", places: "lobby, garden" },
};

/** What is wrong, or what was found, and where; a place is asked for only when it is not a room. */
export function ProblemFields({
  about = "problem",
  rooms,
  room = "",
}: {
  about?: keyof typeof WORDS;
  rooms: { id: string; number: string }[];
  /** The room somebody is looking at. */
  room?: string;
}) {
  const words = WORDS[about];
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
          <Input placeholder={`For example: ${words.places}`} maxLength={80} />
        </FormField>
      ) : null}
      <FormField name="what" label={words.what} required>
        <Textarea
          rows={3}
          maxLength={about === "found" ? 200 : 300}
          placeholder={`For example: ${words.example}`}
        />
      </FormField>
    </>
  );
}
