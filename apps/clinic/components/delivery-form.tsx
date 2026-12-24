"use client";

import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { addDelivery } from "@/app/(app)/pharmacy/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";

const MAX_LINES = 50;

/** What came from the supplier: every batch with its own last day (CLN-27). */
export function DeliveryForm({
  id,
  medicines,
  first,
  tomorrow,
}: {
  /** Made on the server for this page, so a second press is the same delivery. */
  id: string;
  medicines: { id: string; name: string; form: string }[];
  first?: string;
  tomorrow: string;
}) {
  const [lines, setLines] = useState([0]);
  return (
    <ActionForm
      action={addDelivery}
      onSuccess={() => setLines([Math.max(...lines) + 1])}
      aria-label="Add a delivery"
    >
      <input type="hidden" name="id" value={id} />
      <FormField name="supplier" label="Supplier" className="max-w-md">
        <Input autoComplete="off" maxLength={120} />
      </FormField>
      {lines.map((key, i) => (
        <fieldset key={key} className="flex flex-col gap-3 border-t border-border pt-4">
          <legend className="sr-only">Medicine {i + 1}</legend>
          <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_7rem_11rem_minmax(0,1fr)]">
            <FormField name={`medicine_${key}`} label="Medicine" required>
              <Select defaultValue={key === 0 ? (first ?? "") : ""}>
                <option value="">Choose from the list</option>
                {medicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.form.toLowerCase()})
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField name={`quantity_${key}`} label="How many" required>
              <Input type="number" inputMode="numeric" min={1} max={1_000_000} />
            </FormField>
            <FormField name={`expires_${key}`} label="Can be used until" required>
              <Input type="date" min={tomorrow} />
            </FormField>
            <FormField name={`batch_${key}`} label="Batch number">
              <Input autoComplete="off" maxLength={40} />
            </FormField>
          </div>
          {lines.length > 1 ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="self-start"
              onClick={() => setLines((all) => all.filter((x) => x !== key))}
            >
              <X aria-hidden="true" />
              Remove<span className="sr-only"> medicine {i + 1}</span>
            </Button>
          ) : null}
        </fieldset>
      ))}
      {lines.length < MAX_LINES ? (
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          onClick={() => setLines((all) => [...all, Math.max(...all) + 1])}
        >
          <Plus aria-hidden="true" />
          Another medicine
        </Button>
      ) : null}
      <div>
        <SubmitButton>Put it in the stock</SubmitButton>
      </div>
    </ActionForm>
  );
}
