"use client";

import { Input } from "@corex/ui/components/input";
import { Textarea } from "@corex/ui/components/textarea";
import { useState } from "react";
import { FormField } from "@/components/action-form";

export type CompanyValues = {
  id: string;
  name: string;
  contact: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  note: string | null;
  pay_days: number;
};

export function CompanyFields({ company }: { company?: CompanyValues }) {
  return (
    <>
      {company ? <input type="hidden" name="id" value={company.id} /> : null}
      <FormField name="name" label="Name of the company" required>
        <Input maxLength={120} autoComplete="off" defaultValue={company?.name} />
      </FormField>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField name="contact" label="Who to talk to">
          <Input maxLength={120} autoComplete="off" defaultValue={company?.contact ?? ""} />
        </FormField>
        <FormField name="phone" label="Phone or WhatsApp">
          <Input type="tel" autoComplete="off" defaultValue={company?.phone ?? ""} />
        </FormField>
        <FormField name="email" label="Email">
          <Input type="email" autoComplete="off" defaultValue={company?.email ?? ""} />
        </FormField>
        <FormField name="pay_days" label="Days to pay an invoice" required>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={180}
            defaultValue={company?.pay_days ?? 30}
          />
        </FormField>
      </div>
      <FormField name="address" label="Address" hint="Printed on the invoice">
        <Input maxLength={300} autoComplete="off" defaultValue={company?.address ?? ""} />
      </FormField>
      <FormField name="note" label="Note for the hotel">
        <Textarea rows={2} maxLength={500} defaultValue={company?.note ?? ""} />
      </FormField>
    </>
  );
}

const BOX = "size-[22px] shrink-0 accent-primary";
const ROW = "flex min-h-11 cursor-pointer items-center gap-3 text-[15px]";

/** What the company pays; everything that is not ticked is for the guest. */
export function CompanyPays({
  company,
  pays,
  extras,
  parts,
}: {
  company: string;
  pays: {
    pays_room: boolean;
    pays_food: boolean;
    food_a_day_minor: number | null;
    guest_parts: string[];
    pays_extras: string[];
  };
  extras: { id: string; name: string }[];
  /** The parts of the menu; empty without a restaurant. */
  parts: string[];
}) {
  const [food, setFood] = useState(pays.pays_food);
  return (
    <>
      <input type="hidden" name="id" value={company} />
      <fieldset className="flex flex-col">
        <legend className="mb-1.5 text-[15px] font-semibold">The company pays</legend>
        <label className={ROW}>
          <input type="checkbox" name="room" defaultChecked={pays.pays_room} className={BOX} />
          The room, also when the guest leaves late
        </label>
        {extras.map((x) => (
          <label key={x.id} className={ROW}>
            <input
              type="checkbox"
              name="extras"
              value={x.id}
              defaultChecked={pays.pays_extras.includes(x.id)}
              className={BOX}
            />
            {x.name}
          </label>
        ))}
        {parts.length > 0 ? (
          <label className={ROW}>
            <input
              type="checkbox"
              name="food"
              checked={food}
              onChange={(e) => setFood(e.target.checked)}
              className={BOX}
            />
            Meals and drinks in the restaurant
          </label>
        ) : null}
      </fieldset>
      {food && parts.length > 0 ? (
        <>
          <FormField
            name="food_a_day"
            label="For one guest on one day at most"
            hint="Leave empty for no limit. The guest pays the rest"
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              defaultValue={pays.food_a_day_minor ? String(pays.food_a_day_minor / 100) : ""}
            />
          </FormField>
          <fieldset className="flex flex-col">
            <legend className="mb-1.5 text-[15px] font-semibold">
              The guest pays these parts of the menu
            </legend>
            {parts.map((p) => (
              <label key={p} className={ROW}>
                <input
                  type="checkbox"
                  name="guest_parts"
                  value={p}
                  defaultChecked={pays.guest_parts.includes(p)}
                  className={BOX}
                />
                {p}
              </label>
            ))}
          </fieldset>
        </>
      ) : null}
    </>
  );
}
