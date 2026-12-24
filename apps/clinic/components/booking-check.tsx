import { ConfirmAction } from "@corex/product/components/confirm-action";
import { date, personName } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { UserPlus } from "lucide-react";
import Link from "next/link";
import { linkBooking } from "@/app/(app)/appointments/booking-actions";
import { PatientPicker } from "@/components/patient-picker";
import { bookingNo, phoneText } from "@/lib/booking";
import { loadPatient } from "@/lib/patients";
import type { ClinicDb } from "@/lib/supabase";

export type CheckedBooking = {
  id: string;
  number: number;
  full_name: string;
  phone: string;
  date_of_birth: string | null;
};

/** Who booked online: somebody we know, or a new patient (CLN-10). */
export async function BookingCheck({
  db,
  booking,
  appointmentId,
  q,
  chosen,
  timezone,
}: {
  db: ClinicDb;
  booking: CheckedBooking;
  appointmentId: string;
  /** What reception searched for, and the patient they chose from it. */
  q: string | undefined;
  chosen: string | undefined;
  timezone: string;
}) {
  const [matches, picked] = await Promise.all([
    db.rpc("booking_matches", { p_booking_id: booking.id }).then(rows),
    chosen ? loadPatient(db, chosen) : null,
  ]);
  const list = [
    ...(picked && !matches.some((m) => m.id === picked.id)
      ? [{ ...picked, same_phone: false, same_birth: false }]
      : []),
    ...matches,
  ];
  return (
    <Panel
      id="who"
      title="Check who this is"
      caption={`${booking.full_name} booked online. The visit stays apart from the patient records until you choose.`}
      className="scroll-mt-24"
    >
      {list.length === 0 ? (
        <p className="text-ink-soft">
          Nobody has this phone number or this name. Search by another name, or register a new
          patient.
        </p>
      ) : (
        <ul aria-label="Who it may be" className="flex flex-col gap-3">
          {list.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-4 py-3"
            >
              <div className="min-w-0">
                <p className="font-semibold">{personName(p)}</p>
                <p className="text-[15px] text-ink-soft">
                  {[
                    p.patient_number,
                    p.date_of_birth ? `born ${date(p.date_of_birth, timezone)}` : null,
                    phoneText(p.phone) || null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </p>
                <p className="mt-1 flex flex-wrap gap-1.5">
                  {p.same_phone ? <Badge variant="brand">Same phone</Badge> : null}
                  {p.same_birth ? <Badge variant="brand">Same date of birth</Badge> : null}
                  {booking.date_of_birth && p.date_of_birth && !p.same_birth ? (
                    <Badge variant="warning">Other date of birth</Badge>
                  ) : null}
                </p>
              </div>
              <ConfirmAction
                action={linkBooking}
                fields={{ booking: booking.id, patient: p.id, appointment: appointmentId }}
                triggerLabel={
                  <>
                    This is the patient<span className="sr-only">: {personName(p)}</span>
                  </>
                }
                triggerVariant={p.same_phone || p.id === chosen ? "primary" : "secondary"}
                title={`Is this ${personName(p)}?`}
                description={`${bookingNo(booking.number)} goes to ${p.patient_number}. Ask for the date of birth when you are not sure: family members often share a phone.`}
                confirmLabel="Yes, this is the patient"
                variant="primary"
              />
            </li>
          ))}
        </ul>
      )}
      <PatientPicker
        db={db}
        basePath={`/appointments/${appointmentId}`}
        anchor="who"
        q={q}
        timezone={timezone}
        canRegister={false}
        compact
      />
      <div>
        <Link
          className={buttonVariants({ variant: list.length ? "secondary" : "primary" })}
          href={`/patients/new?booking=${booking.id}`}
        >
          <UserPlus aria-hidden="true" />
          Register as a new patient
        </Link>
      </div>
    </Panel>
  );
}
