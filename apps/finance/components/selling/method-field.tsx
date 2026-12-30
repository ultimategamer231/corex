import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { FormField } from "@/components/action-form";
import type { MoneyPlace } from "@/components/money/fields";
import { options } from "@/components/money/options";
import { words } from "@/words";
import { METHODS } from "./methods";

/** How it was paid. The account says it already, until somebody chooses something else. */
export function MethodField({
  label,
  place,
  places,
}: {
  label: string;
  /** The account that was chosen. */
  place: string | undefined;
  places: readonly MoneyPlace[];
}) {
  const [chosen, setChosen] = useState<string>();
  const type = places.find((p) => p.id === place)?.type;
  const usual = METHODS.some((m) => m.id === type) ? type : "";
  return (
    <FormField name="method" label={label} required>
      <Select value={chosen ?? usual} onChange={(e) => setChosen(e.target.value)}>
        <option value="">{words.money.choose}</option>
        {options(METHODS)}
      </Select>
    </FormField>
  );
}
