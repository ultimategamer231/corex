"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { useEffect } from "react";
import { opened, sayPaid } from "@/app/d/[token]/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { options } from "@/components/money/options";
import { words } from "@/words";
import { METHODS } from "./methods";

const W = words.guest;

export function Seen({ token }: { token: string }) {
  useEffect(() => {
    // Only for "your customer opened it"; the page works without it.
    void opened(token).catch(() => undefined);
  }, [token]);
  return null;
}

export function PaidForm({ token, business }: { token: string; business: string }) {
  return (
    <section aria-labelledby="paid" className={`${CARD} p-5 sm:px-9 sm:py-7`}>
      <h2 id="paid" className="font-display text-[19px] font-bold">
        {W.payTitle}
      </h2>
      <p className="mt-1 mb-4 text-muted">{W.payAbout(business)}</p>
      <ActionForm action={sayPaid} aria-label={W.payTitle}>
        <input type="hidden" name="token" value={token} />
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <FormField name="method" label={W.how} required>
            <Select defaultValue="">
              <option value="">{W.choose}</option>
              {options(METHODS)}
            </Select>
          </FormField>
          <FormField name="reference" label={W.reference} hint={W.referenceHint}>
            <Input maxLength={120} autoComplete="off" />
          </FormField>
          <FormField name="note" label={W.note} className="sm:col-span-2">
            <Input maxLength={500} autoComplete="off" />
          </FormField>
        </div>
        <SubmitButton className="self-start max-sm:w-full">{W.send}</SubmitButton>
      </ActionForm>
    </section>
  );
}
