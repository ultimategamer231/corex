"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { useState } from "react";
import { FormField } from "@/components/action-form";
import { AUDIENCE, type Audience, type EventRow } from "@/lib/events";

export function EventFields({
  id,
  event,
  today,
  departments,
}: {
  id: string;
  event?: EventRow;
  today: string;
  departments: { id: string; name: string }[];
}) {
  const [audience, setAudience] = useState<Audience>(event?.audience ?? "everyone");
  return (
    <>
      <input type="hidden" name="id" value={id} />
      {event ? null : <input type="hidden" name="is_new" value="on" />}
      <FormField name="name" label="Name" required>
        <Input defaultValue={event?.name} maxLength={80} autoComplete="off" />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="date" label="Day" required>
          <Input
            type="date"
            defaultValue={event?.event_date}
            min={event && event.event_date < today ? event.event_date : today}
          />
        </FormField>
        <FormField name="time" label="Begins at" required>
          <Input type="time" defaultValue={event?.starts_at.slice(0, 5)} />
        </FormField>
        <FormField name="place" label="Place" hint="For example Main hall">
          <Input defaultValue={event?.place ?? ""} maxLength={80} autoComplete="off" />
        </FormField>
        <FormField name="reading" label="Bible reading" hint="For example Psalm 100">
          <Input defaultValue={event?.reading ?? ""} maxLength={60} autoComplete="off" />
        </FormField>
        <FormField name="audience" label="Who is it for" required>
          <Select value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>
            {Object.entries(AUDIENCE).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
        {audience === "department" ? (
          <FormField name="department" label="Department" required>
            <Select defaultValue={event?.department_id ?? ""}>
              <option value="">Choose</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </FormField>
        ) : null}
      </div>
      {audience === "people" ? (
        <p className="text-sm text-ink-soft">You choose them after saving.</p>
      ) : null}
      <FormField name="note" label="Note">
        <Textarea rows={2} defaultValue={event?.note ?? ""} maxLength={500} />
      </FormField>
    </>
  );
}
