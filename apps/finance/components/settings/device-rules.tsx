"use client";

import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { saveDeviceRules } from "@/app/(app)/settings/devices/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { type Choice, options } from "@/components/money/options";
import { words } from "@/words";

const W = words.device.settings;
const DAYS = [1, 7, 14, 30];

/** What counts for every device. */
export function DeviceRules({
  owner,
  keepDays,
  numbers: first,
  holder,
  devices,
}: {
  owner: boolean;
  keepDays: number;
  numbers: string;
  holder: string;
  devices: Choice[];
}) {
  const [numbers, setNumbers] = useState(first);
  return (
    <ActionForm action={saveDeviceRules} resetOnSuccess={false} aria-label={W.rules}>
      <FormField name="keep_days" label={W.keep}>
        <Select defaultValue={keepDays} disabled={!owner}>
          {DAYS.map((n) => (
            <option key={n} value={n}>
              {W.keepDays(n)}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField name="numbers" label={W.way} hint={numbers === "one" ? W.wayHint : undefined}>
        <Select value={numbers} disabled={!owner} onChange={(e) => setNumbers(e.target.value)}>
          <option value="device">{W.wayDevice}</option>
          <option value="one">{W.wayOne}</option>
        </Select>
      </FormField>
      {numbers === "one" ? (
        <FormField name="holder" label={W.holder}>
          <Select defaultValue={holder} disabled={!owner}>
            <option value="">{W.holderNone}</option>
            {options(devices)}
          </Select>
        </FormField>
      ) : null}
      {owner ? (
        <div>
          <SubmitButton>{words.setup.save}</SubmitButton>
        </div>
      ) : null}
    </ActionForm>
  );
}
