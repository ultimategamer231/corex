import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { createCounterparty, updateCounterparty } from "@/app/(app)/counterparties/actions";
import type { Contact } from "@/lib/contacts";
import { words } from "@/words";
import { ActionForm, FormField, SubmitButton } from "./action-form";
import { CARD } from "./card";

const W = words.contacts;

const asOpened = ({ name, type, phone, email, address, tax_number, note, remind }: Contact) =>
  JSON.stringify({ name, type, phone, email, address, tax_number, note, remind });

/** A new customer or supplier, or a change of one. */
export function ContactForm({ id, contact }: { id: string; contact?: Contact }) {
  return (
    <ActionForm
      action={contact ? updateCounterparty : createCounterparty}
      work={contact ? undefined : "contact"}
      resetOnSuccess={false}
      aria-label={contact ? W.editTitle(contact.name) : W.add}
    >
      <input type="hidden" name="id" value={id} />
      {contact ? <input type="hidden" name="was" value={asOpened(contact)} /> : null}
      <div className={`${CARD} grid max-w-3xl gap-x-4 gap-y-5 p-4 sm:grid-cols-2 sm:p-6`}>
        <FormField name="name" label={W.name} required>
          <Input defaultValue={contact?.name} maxLength={120} autoComplete="off" />
        </FormField>
        <FormField name="type" label={W.kind} required>
          <Select defaultValue={contact?.type ?? ""}>
            <option value="">{W.choose}</option>
            {Object.entries(W.kinds).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField name="phone" label={W.phone}>
          <Input type="tel" defaultValue={contact?.phone ?? ""} maxLength={60} autoComplete="off" />
        </FormField>
        <FormField name="email" label={W.email}>
          <Input
            type="email"
            defaultValue={contact?.email ?? ""}
            maxLength={200}
            autoComplete="off"
          />
        </FormField>
        <FormField name="address" label={W.address}>
          <Textarea rows={2} defaultValue={contact?.address ?? ""} maxLength={300} />
        </FormField>
        <FormField name="tax_number" label={W.taxNumber}>
          <Input defaultValue={contact?.tax_number ?? ""} maxLength={60} autoComplete="off" />
        </FormField>
        {contact && contact.type !== "vendor" ? (
          <FormField name="remind" label={W.remind} className="sm:col-span-2">
            <Select defaultValue={contact.remind ? "yes" : "no"}>
              <option value="yes">{W.remindYes}</option>
              <option value="no">{W.remindNo}</option>
            </Select>
          </FormField>
        ) : null}
        <FormField name="note" label={W.note} hint={W.noteHint} className="sm:col-span-2">
          <Textarea rows={2} defaultValue={contact?.note ?? ""} maxLength={1000} />
        </FormField>
        <div className="sm:col-span-2">
          <SubmitButton variant="accent" size="lg" className="max-sm:w-full">
            {contact ? W.save : W.add}
          </SubmitButton>
        </div>
      </div>
    </ActionForm>
  );
}
