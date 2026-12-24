"use client";

import { ActionForm, FormField, SubmitButton } from "@corex/product/components/action-form";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { join } from "@/app/(guest)/actions";

const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, i, 1)),
  ),
);

export function BirthdayOptions() {
  return (
    <>
      <option value="">Rather not say</option>
      {MONTHS.map((month, i) => (
        <option key={month} value={i + 1}>
          {month}
        </option>
      ))}
    </>
  );
}

export function JoinForm({
  orgName,
  place,
  friend,
  birthdayItem,
  note,
}: {
  orgName: string;
  /** Code of the table that was scanned. */
  place?: string;
  /** Code of the guest who sent the invitation. */
  friend?: string;
  birthdayItem: string | null;
  note?: string;
}) {
  return (
    <ActionForm action={join} resetOnSuccess={false} aria-label="Get your stamp card">
      <input type="hidden" name="place" value={place ?? ""} />
      <input type="hidden" name="friend" value={friend ?? ""} />
      <FormField name="name" label="Your name" required>
        <Input autoComplete="name" maxLength={80} />
      </FormField>
      <FormField name="phone" label="Phone number" required>
        <Input type="tel" autoComplete="tel" inputMode="tel" placeholder="0770 001 234" />
      </FormField>
      <FormField
        name="birthday_month"
        label="Birthday month"
        hint={birthdayItem ? `For your birthday treat: ${birthdayItem.toLowerCase()}.` : undefined}
      >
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
        {orgName} may message me about my rewards. I can stop this at any time.
      </label>
      <SubmitButton
        variant="accent"
        size="lg"
        pendingLabel="Making your card..."
        className="w-full"
      >
        Get my stamp card
      </SubmitButton>
      {note ? <p className="text-center text-sm text-muted">{note}</p> : null}
    </ActionForm>
  );
}
