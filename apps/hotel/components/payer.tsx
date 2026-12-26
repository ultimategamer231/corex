"use client";

import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { Select } from "@corex/ui/components/select";
import { Building2 } from "lucide-react";
import Link from "next/link";
import { cancelLine } from "@/app/(app)/bills/actions";
import { setPayer } from "@/app/(app)/companies/actions";
import { FormField } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import type { Payer as Company } from "@/lib/company-data";
import { shortDay } from "@/lib/days";

/** The guest pays, or a company does; the front desk can change it while the booking is open. */
export function Payer({
  booking,
  company,
  name,
  payers,
  open,
}: {
  booking: string;
  company: string | null;
  name: string | null;
  payers: readonly Company[];
  open: boolean;
}) {
  const payer = payers.find((p) => p.id === company);
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-[15px]">
        {company ? (
          <>
            <strong>{name}</strong> pays {payer?.pays ? payer.pays : "nothing now"}. The rest is on
            the bill of the guest.
          </>
        ) : (
          "The guest pays everything."
        )}
      </p>
      {open && payers.length > 0 ? (
        <FormDialog
          size="sm"
          trigger={
            <>
              <Building2 aria-hidden="true" />
              Change who pays
            </>
          }
          title="Who pays for this booking?"
          description="What is on a bill stays there. The coming nights get the price of the company, or of the list."
          action={setPayer}
        >
          <input type="hidden" name="booking" value={booking} />
          <FormField
            name="company"
            label="Who pays?"
            hint="Only for people the company named, on its page"
          >
            <Select defaultValue={company ?? ""}>
              <option value="">The guest</option>
              {payers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </FormField>
        </FormDialog>
      ) : null}
    </div>
  );
}

/** What of this stay is on the invoices of the company. */
export function InvoiceLines({
  lines,
  currency,
  open,
}: {
  lines: {
    id: string;
    bill_id: string;
    what: string;
    amount_minor: number;
    night: string | null;
    day: string;
    reverses_id: string | null;
  }[];
  currency: string;
  open: boolean;
}) {
  const gone = new Set(lines.flatMap((l) => (l.reverses_id ? [l.id, l.reverses_id] : [])));
  const left = lines.filter((l) => !gone.has(l.id));
  if (left.length === 0) return null;
  return (
    <details className="mt-3">
      <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
        On the invoice:{" "}
        {money(
          left.reduce((t, l) => t + l.amount_minor, 0),
          currency,
        )}
      </summary>
      <ul className="flex flex-col divide-y divide-border-strong/40">
        {left.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-3 py-2">
            <span className="min-w-0">
              <Link
                href={`/bills/${l.bill_id}`}
                className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
              >
                {l.what}
              </Link>
              <span className="-mt-2 block text-sm text-muted">{shortDay(l.night ?? l.day)}</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="tabular-nums">{money(l.amount_minor, currency)}</span>
              {open ? (
                <ConfirmAction
                  action={cancelLine}
                  fields={{ id: l.id }}
                  triggerVariant="ghost"
                  triggerLabel={
                    <>
                      Take back<span className="sr-only"> {l.what}</span>
                    </>
                  }
                  title={`Take back "${l.what}"?`}
                  description="A second line takes it off the invoice, and both stay. When it needs a second person, the office is asked."
                  reasonLabel="Why?"
                  confirmLabel="Take back"
                />
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
