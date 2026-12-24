"use client";

import { cn } from "@corex/ui/lib/utils";
import { Send } from "lucide-react";
import { useState } from "react";
import { sendToDoctor } from "@/app/(app)/queue/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { shortName } from "@/lib/clinic";

export type DoctorChoice = { id: string; name: string; detail: string };

/** Chooses a doctor for one patient, each with how busy they are. */
export function SendForm({
  entryId,
  doctors,
  current,
}: {
  entryId: string;
  doctors: DoctorChoice[];
  /** The doctor the patient is with now, when changing. */
  current?: string;
}) {
  const [chosen, setChosen] = useState(
    () => (doctors.find((d) => d.id !== current) ?? doctors[0])?.id ?? "",
  );
  const doctor = doctors.find((d) => d.id === chosen);
  return (
    <ActionForm action={sendToDoctor} resetOnSuccess={false} aria-label="Send to a doctor">
      <input type="hidden" name="id" value={entryId} />
      <fieldset className="flex flex-col gap-2.5">
        <legend className="sr-only">Doctor</legend>
        {doctors.map((d) => (
          <label
            key={d.id}
            className={cn(
              "grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3.5 rounded-xl border-[1.5px] px-4 py-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary",
              d.id === chosen
                ? "border-primary bg-tint"
                : "border-border bg-background hover:border-primary",
            )}
          >
            <input
              type="radio"
              name="doctor_id"
              value={d.id}
              checked={d.id === chosen}
              onChange={() => setChosen(d.id)}
              className="row-span-2 size-5 accent-primary"
            />
            <span className="font-semibold text-ink">{d.name}</span>
            <span className="text-sm text-ink-soft">{d.detail}</span>
          </label>
        ))}
      </fieldset>
      <SubmitButton variant="accent" pendingLabel="Sending..." className="w-full">
        <Send aria-hidden="true" />
        Send to {doctor ? shortName(doctor.name) : "the doctor"}
      </SubmitButton>
    </ActionForm>
  );
}
