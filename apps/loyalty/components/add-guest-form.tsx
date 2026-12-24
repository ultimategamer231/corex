"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { addGuest } from "@/app/(app)/counter-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { BirthdayOptions } from "@/components/join-form";

export function AddGuestForm() {
  return (
    <ActionForm action={addGuest} className="max-w-lg" aria-label="Add a guest">
      <FormField name="name" label="Name" required>
        <Input autoComplete="off" maxLength={80} />
      </FormField>
      <FormField
        name="phone"
        label="Phone number"
        hint="Later visits can be found with this number."
        required
      >
        <Input type="tel" autoComplete="off" placeholder="0770 001 234" />
      </FormField>
      <FormField name="birthday_month" label="Birthday month">
        <Select defaultValue="">
          <BirthdayOptions />
        </Select>
      </FormField>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[15px] leading-snug text-ink-soft">
        <input
          type="checkbox"
          name="consent"
          className="mt-0.5 size-[22px] shrink-0 accent-primary"
        />
        The guest said yes to messages about their rewards. Ask first.
      </label>
      <SubmitButton size="lg" className="self-start">
        Add the guest
      </SubmitButton>
    </ActionForm>
  );
}
