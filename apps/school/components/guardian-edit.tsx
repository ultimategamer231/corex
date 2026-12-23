"use client";

import { Button } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { Input } from "@corex/ui/components/input";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { updateGuardian } from "@/app/(app)/students/actions";

export type GuardianDetails = {
  id: string;
  first_name: string;
  last_name: string;
  relationship: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
};

/** The boxes for a guardian's details, in the forms that add and change one. */
export function GuardianBoxes({ guardian }: { guardian?: GuardianDetails }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField name="first_name" label="First name" required>
        <Input defaultValue={guardian?.first_name} autoComplete="off" />
      </FormField>
      <FormField name="last_name" label="Last name" required>
        <Input defaultValue={guardian?.last_name} autoComplete="off" />
      </FormField>
      <FormField name="relationship" label="Relationship">
        <Input
          defaultValue={guardian?.relationship ?? ""}
          placeholder="Mother"
          autoComplete="off"
        />
      </FormField>
      <FormField name="phone" label="Phone">
        <Input type="tel" defaultValue={guardian?.phone ?? ""} autoComplete="off" />
      </FormField>
      <FormField name="whatsapp" label="WhatsApp" hint="Leave empty if it is the phone number">
        <Input type="tel" defaultValue={guardian?.whatsapp ?? ""} autoComplete="off" />
      </FormField>
      <FormField name="email" label="Email">
        <Input type="email" defaultValue={guardian?.email ?? ""} autoComplete="off" />
      </FormField>
    </div>
  );
}

export function GuardianEdit({ guardian }: { guardian: GuardianDetails }) {
  const [open, setOpen] = useState(false);
  const name = `${guardian.first_name} ${guardian.last_name}`;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          <Pencil aria-hidden="true" />
          Edit<span className="sr-only"> {name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogTitle className="pr-10 text-xl font-bold">Edit {name}</DialogTitle>
        <DialogDescription>Changes apply to all of their children.</DialogDescription>
        <ActionForm
          action={updateGuardian}
          resetOnSuccess={false}
          onSuccess={() => setOpen(false)}
          aria-label={`Edit ${name}`}
        >
          <input type="hidden" name="guardian_id" value={guardian.id} />
          <GuardianBoxes guardian={guardian} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton>Save</SubmitButton>
          </div>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
