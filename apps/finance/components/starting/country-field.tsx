"use client";

import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { FormField } from "@/components/action-form";
import { words } from "@/words";

/** The country, with one sentence when nobody checked its rules (FIN-92). */
export function CountryField({
  list,
  checked,
  start,
}: {
  list: { code: string; name: string }[];
  /** The countries whose rules were looked up. */
  checked: string[];
  start: string;
}) {
  const [country, setCountry] = useState(start);
  return (
    <FormField
      name="country"
      label={words.start.country}
      hint={checked.includes(country) ? undefined : words.taxes.setup.notChecked}
      required
    >
      <Select value={country} onChange={(e) => setCountry(e.target.value)}>
        {list.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </Select>
    </FormField>
  );
}
