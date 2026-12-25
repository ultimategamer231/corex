"use client";

import { Button } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { Select } from "@corex/ui/components/select";
import { FileText } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createNextInvoice } from "@/app/(app)/clients/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { MONTHS_PER_INVOICE } from "@/lib/clients";

/** Makes the draft for the coming year or months now, and opens it. */
export function NextInvoice({
  subscriptionId,
  monthly,
  months,
  from,
}: {
  subscriptionId: string;
  monthly: boolean;
  months: number;
  /** The first day it covers, written out. */
  from: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          <FileText aria-hidden="true" />
          {monthly ? "Create next invoice" : "Create renewal invoice"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-10 text-xl font-bold">
          {monthly ? "Create the next invoice" : "Create the renewal invoice"}
        </DialogTitle>
        <DialogDescription className="text-[15px] text-ink-soft">
          A draft for the {monthly ? "time" : "year"} from {from}, with the price and extras of this
          client. You can change it before you send it.
        </DialogDescription>
        <ActionForm
          action={createNextInvoice}
          resetOnSuccess={false}
          aria-label="Create the next invoice"
          onSuccess={(state) => {
            if (state.data?.invoiceId) router.push(`/invoices/${state.data.invoiceId}`);
          }}
        >
          <input type="hidden" name="subscriptionId" value={subscriptionId} />
          {monthly ? (
            <FormField
              name="months"
              label="It covers"
              hint="Only this invoice; the next ones stay as set for the client"
            >
              <Select defaultValue={String(months)}>
                {MONTHS_PER_INVOICE.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
            </FormField>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton variant="primary" pendingLabel="Creating...">
              Create draft
            </SubmitButton>
          </div>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
