"use client";

import { formatPhone } from "@corex/core/phone";
import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { UserRoundCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { findGuests, type KnownGuest } from "@/app/(app)/bookings/actions";
import { FormField } from "@/components/action-form";
import { Tick } from "@/components/tick";
import { monthYear } from "@/lib/days";

function before(g: KnownGuest): string {
  if (g.stays === 0) return "In your guest list.";
  const times = g.stays === 1 ? "once" : g.stays === 2 ? "twice" : `${g.stays} times`;
  return `Stayed here ${times}, last in ${monthYear(g.last ?? "")}.`;
}

/** Name and phone of a guest; somebody who was here before is offered while typing. */
export function GuestPicker({
  chosen = null,
  about = "this stay",
}: {
  chosen?: KnownGuest | null;
  about?: string;
}) {
  const [guest, setGuest] = useState<KnownGuest | null>(chosen);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [known, setKnown] = useState<KnownGuest[]>([]);
  const [newId] = useState(() => crypto.randomUUID());
  // The phone says more than the name, so it is looked up first.
  const text = phone.replace(/\D/g, "").length >= 6 ? phone : name.trim();
  useEffect(() => {
    if (guest || text.length < 3) return;
    let old = false;
    const timer = setTimeout(() => {
      void findGuests(text)
        .then((found) => {
          if (!old) setKnown(found);
        })
        // Without a connection there is nobody to offer; the form still works.
        .catch(() => undefined);
    }, 300);
    return () => {
      old = true;
      clearTimeout(timer);
    };
  }, [text, guest]);

  if (guest)
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-tint px-4 py-3 text-primary-dark">
        <input type="hidden" name="guest_id" value={guest.id} />
        <input type="hidden" name="new_guest_id" value={newId} />
        <input type="hidden" name="name" value={guest.name} />
        <UserRoundCheck aria-hidden="true" className="size-5 shrink-0" />
        <p className="min-w-0 flex-1 text-[15px]">
          <strong>{guest.name}</strong>
          {guest.phone ? `, ${formatPhone(guest.phone)}` : ""}. {before(guest)}
          {guest.note ? ` ${guest.note}` : ""}
        </p>
        <Button variant="secondary" size="sm" onClick={() => setGuest(null)}>
          <X aria-hidden="true" />
          Somebody else
        </Button>
      </div>
    );
  return (
    <>
      <input type="hidden" name="new_guest_id" value={newId} />
      <div className="grid gap-4 md:grid-cols-2">
        <FormField name="name" label="Name" required>
          <Input autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField name="phone" label="Phone or WhatsApp">
          <Input
            type="tel"
            autoComplete="off"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </FormField>
      </div>
      <div aria-live="polite" className="empty:hidden">
        {text.length >= 3 && known.length > 0 ? (
          <ul className="flex flex-col divide-y divide-primary/20 rounded-lg bg-tint px-4 text-primary-dark">
            {known.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <p className="min-w-0 flex-1 text-[15px]">
                  <strong>{g.name}</strong>
                  {g.phone ? `, ${formatPhone(g.phone)}` : ""}. {before(g)}
                </p>
                <Button variant="secondary" size="sm" onClick={() => setGuest(g)}>
                  Use this guest<span className="sr-only"> {g.name}</span>
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <Tick name="messages_ok" label={`The guest agrees to receive messages about ${about}`} />
    </>
  );
}
