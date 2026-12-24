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
import { Select } from "@corex/ui/components/select";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addTool } from "@/app/(app)/hub/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { HUB_TYPE_LABELS } from "@/lib/hub";

/** A title is enough to start; everything else is filled in on the tool's own page. */
export function AddTool() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="accent">
          <Plus aria-hidden="true" />
          Add a tool
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-10 text-xl font-bold">Add a tool</DialogTitle>
        <DialogDescription className="text-[15px] text-ink-soft">
          It starts as a draft. Nobody sees it until you publish it.
        </DialogDescription>
        <ActionForm
          action={addTool}
          resetOnSuccess={false}
          aria-label="Add a tool"
          onSuccess={(state) => {
            if (state.data?.toolId) router.push(`/hub/${state.data.toolId}`);
          }}
        >
          <FormField name="title" label="Title" required>
            <Input maxLength={80} autoComplete="off" />
          </FormField>
          <FormField name="type" label="Type" required>
            <Select defaultValue="template">
              {Object.entries(HUB_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton variant="primary">Add as a draft</SubmitButton>
          </div>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
