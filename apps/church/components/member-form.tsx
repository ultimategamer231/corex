"use client";

import type { FormState } from "@corex/product/form-state";
import { Alert } from "@corex/ui/components/alert";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type * as React from "react";
import { ActionForm, FormField, SubmitButton, useFormResult } from "@/components/action-form";
import { Tick } from "@/components/tick";

export type MemberValues = {
  id: string;
  first_name: string;
  last_name: string;
  gender: string | null;
  birth_date: string | null;
  phone: string | null;
  address: string | null;
  joined_on: string | null;
  no_messages: boolean;
};

export function MemberForm({
  action,
  isNew,
  values,
  today,
  children,
}: {
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  isNew: boolean;
  /** A new member already has an id, so pressing the button twice adds one person. */
  values: MemberValues;
  today: string;
  /** The branch, where there is a choice. */
  children?: React.ReactNode;
}) {
  return (
    <ActionForm
      action={action}
      resetOnSuccess={false}
      aria-label={isNew ? "Add a member" : "Edit"}
      className="max-w-3xl rounded-xl border border-border bg-background p-5 md:p-6"
    >
      <input type="hidden" name="id" value={values.id} />
      {isNew ? <input type="hidden" name="is_new" value="true" /> : null}
      <SameName />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="first_name" label="First name" required>
          <Input defaultValue={values.first_name} maxLength={60} autoComplete="off" />
        </FormField>
        <FormField name="last_name" label="Last name" required>
          <Input defaultValue={values.last_name} maxLength={60} autoComplete="off" />
        </FormField>
        <FormField name="phone" label="Phone" hint="The number they use for WhatsApp.">
          <Input type="tel" defaultValue={values.phone ?? ""} autoComplete="off" />
        </FormField>
        <FormField name="gender" label="Gender">
          <Select defaultValue={values.gender ?? ""}>
            <option value="">Not recorded</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </Select>
        </FormField>
        <FormField name="birth_date" label="Birthday">
          <Input type="date" max={today} defaultValue={values.birth_date ?? ""} />
        </FormField>
        <FormField
          name="joined_on"
          label="Member since"
          hint={isNew ? "Leave empty for somebody who joins today." : undefined}
        >
          <Input type="date" max={today} defaultValue={values.joined_on ?? ""} />
        </FormField>
        <FormField name="address" label="Address" className="sm:col-span-2">
          <Input defaultValue={values.address ?? ""} maxLength={160} autoComplete="off" />
        </FormField>
        {children}
      </div>
      <Tick
        name="no_messages"
        label="Does not want messages from the church"
        defaultChecked={values.no_messages}
      />
      <SubmitButton variant="accent" size="lg" className="self-start">
        {isNew ? "Add the member" : "Save"}
      </SubmitButton>
    </ActionForm>
  );
}

/** Two people can have one name, but usually it is the same person twice. */
function SameName() {
  const { data } = useFormResult();
  if (!data?.same) return null;
  return (
    <Alert tone="info">
      <a
        href={`/members/${data.same}`}
        className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
      >
        Look at that member
      </a>
      <Tick name="somebody_else" label="This is somebody else with the same name" />
    </Alert>
  );
}
