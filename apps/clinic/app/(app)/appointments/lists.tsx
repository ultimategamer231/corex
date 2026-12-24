import { whatsappNumber } from "@corex/core/phone";
import { SendList } from "@corex/product/components/send-list";
import { rows } from "@corex/product/queries";
import { smsSender } from "@corex/product/sms";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { CalendarCheck, MessageCircle, Smartphone } from "lucide-react";
import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import {
  bookingNo,
  clock,
  dayAndTime,
  depositStatus,
  reminderText,
  phoneText,
} from "@/lib/booking";
import { bookingsToCheck } from "@/lib/bookings";
import { loadClinicians, timeOf } from "@/lib/clinic";
import { demoInstance } from "@/lib/demo";
import { getFeatures } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import type { Session } from "@/lib/session";
import { logReminder, textReminder } from "./booking-actions";

/** Online bookings without a patient record. */
export async function OnlineTab({ session: { supabase } }: { session: Session }) {
  const [{ timezone }, list, clinicians] = await Promise.all([
    getSettings(),
    bookingsToCheck(supabase),
    loadClinicians(supabase),
  ]);
  const doctor = new Map(clinicians.map((c) => [c.id, c.name]));
  return (
    <>
      <AutoRefresh />
      {list.length === 0 ? (
        <EmptyState
          icon={<Smartphone />}
          title="Every online booking is checked"
          description="New bookings appear here by themselves."
        />
      ) : (
        <ul aria-label="Booked online" className="flex max-w-4xl flex-col gap-3">
          {list.map((a) => {
            const b = a.bookings;
            const deposit = b.deposits
              .toSorted((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at))
              .at(0);
            return (
              <li
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-background p-4 sm:p-5"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="font-display text-lg font-bold">{b.full_name}</p>
                  <p>
                    {dayAndTime(a.starts_at, timezone)}
                    <span className="text-ink-soft">, {doctor.get(a.clinician_id) ?? ""}</span>
                  </p>
                  <p className="text-[15px] text-ink-soft">
                    {bookingNo(b.number)}, {b.services?.online_name ?? b.services?.name},{" "}
                    {phoneText(b.phone)}
                  </p>
                  {deposit ? (
                    <p>
                      <Badge variant={depositStatus(deposit.status).variant}>
                        Deposit: {depositStatus(deposit.status).label.toLowerCase()}
                      </Badge>
                    </p>
                  ) : null}
                </div>
                <Link
                  className={buttonVariants({ variant: "primary" })}
                  href={`/appointments/${a.id}#who`}
                >
                  Check who this is<span className="sr-only">: {b.full_name}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** Tomorrow's patients who got no reminder yet: one press each. */
export async function RemindersTab({ session: { supabase } }: { session: Session }) {
  const [{ orgName, phone, timezone }, { on }, due] = await Promise.all([
    getSettings(),
    getFeatures(),
    supabase.rpc("reminders_due").then(rows),
  ]);
  const without = due.filter((d) => !whatsappNumber(d.phone));
  const sms = on.has("sms_messages") && smsSender() !== null;
  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <SendList
        showText
        whatsapp={on.has("whatsapp_reminders")}
        log={logReminder}
        text={sms ? textReminder : undefined}
        demo={demoInstance() !== null}
        empty={
          <EmptyState
            icon={<MessageCircle />}
            title="Nobody is left to remind"
            description="Everybody who comes tomorrow has a reminder, or nobody is booked."
          />
        }
        items={due.flatMap((d) => {
          const number = whatsappNumber(d.phone);
          if (!number) return [];
          return {
            key: d.appointment_id,
            name: d.name,
            href: `/appointments/${d.appointment_id}`,
            number,
            reason: `Tomorrow at ${clock(timeOf(d.starts_at, timezone))}${d.sms_failed ? ". The SMS did not arrive." : ""}`,
            text: reminderText(d, { orgName, phone, timezone }),
            fields: { appointment: d.appointment_id },
          };
        })}
      />
      {without.length ? (
        <section aria-labelledby="no-number" className="rounded-xl bg-surface-muted p-5">
          <h2 id="no-number" className="flex items-center gap-2 font-semibold">
            <CalendarCheck aria-hidden="true" className="size-5 text-primary" />
            No phone number on the record
          </h2>
          <p className="text-[15px] text-ink-soft">
            {without.map((d) => `${d.name} (${clock(timeOf(d.starts_at, timezone))})`).join(", ")}
          </p>
        </section>
      ) : null}
    </div>
  );
}
