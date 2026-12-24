import { Select } from "@corex/ui/components/select";
import type * as React from "react";
import type { Ward } from "@/lib/wards";

/** The free beds, ward by ward, with what a night costs. */
export function BedSelect({
  wards,
  ...props
}: { wards: Ward[] } & Omit<React.ComponentProps<typeof Select>, "children">) {
  return (
    <Select defaultValue="" {...props}>
      <option value="">Choose a bed</option>
      {wards.map((w) => (
        <optgroup key={w.id} label={w.price ? `${w.name}, ${w.price} a night` : w.name}>
          {w.beds.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  );
}
