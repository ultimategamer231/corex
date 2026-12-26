"use client";

import { formatPhone } from "@corex/core/phone";
import { Select } from "@corex/ui/components/select";
import { FormField } from "@/components/action-form";
import { GuestPicker } from "@/components/guest-picker";
import type { KnownGuest } from "@/app/(app)/bookings/actions";
import type { Payer } from "@/lib/company-data";

/**
 * Who comes, and who pays. For a company the guest is one of the people it named: anybody
 * else pays their own bill until the company says yes.
 */
export function WhoPays({
  payers,
  company,
  onCompany,
  chosen = null,
}: {
  payers: readonly Payer[];
  company: string;
  onCompany: (id: string) => void;
  chosen?: KnownGuest | null;
}) {
  const payer = payers.find((p) => p.id === company);
  return (
    <>
      {payers.length > 0 ? (
        <FormField
          name="company"
          label="Who pays?"
          hint={payer?.pays ? `${payer.name} pays ${payer.pays}` : undefined}
        >
          <Select value={company} onChange={(e) => onCompany(e.target.value)}>
            <option value="">The guest</option>
            {payers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </FormField>
      ) : null}
      {payer ? (
        payer.guests.length === 0 ? (
          <p className="text-[15px] font-semibold text-warning">
            {payer.name} has not named anybody yet. The Manager adds the names on the page of the
            company.
          </p>
        ) : (
          <>
            <input type="hidden" name="new_guest_id" value={payer.id} />
            <input type="hidden" name="name" value={payer.name} />
            <FormField
              name="guest_id"
              label="Who comes?"
              hint="People the company named. Anybody else pays their own bill"
              required
            >
              <Select
                key={payer.id}
                defaultValue={payer.guests.find((g) => g.id === chosen?.id)?.id ?? ""}
              >
                <option value="" disabled>
                  Choose
                </option>
                {payer.guests.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                    {g.phone ? `, ${formatPhone(g.phone)}` : ""}
                  </option>
                ))}
              </Select>
            </FormField>
          </>
        )
      ) : (
        <GuestPicker chosen={chosen} />
      )}
    </>
  );
}
