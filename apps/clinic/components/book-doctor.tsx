"use client";

import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** Shows the free times of one doctor, or of everybody. */
export function BookDoctor({
  doctors,
  chosen,
  keep,
}: {
  doctors: { id: string; name: string }[];
  chosen: string;
  /** The rest of the page's address. */
  keep: Record<string, string>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-1.5" aria-busy={pending}>
      <Label htmlFor="doctor">Doctor</Label>
      <Select
        id="doctor"
        className="min-h-13"
        defaultValue={chosen}
        onChange={(event) => {
          const doctor = event.target.value;
          const query = new URLSearchParams({ ...keep, ...(doctor ? { doctor } : {}) });
          startTransition(() => router.replace(`/book/time?${query}`, { scroll: false }));
        }}
      >
        <option value="">Any doctor who is free</option>
        {doctors.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </Select>
      <p role="status" className="sr-only">
        {pending ? "Looking for free times" : ""}
      </p>
    </div>
  );
}
