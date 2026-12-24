import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { PageHeader } from "@corex/ui/components/page-header";
import { formatDateTime } from "@corex/core/dates";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Section } from "@corex/product/components/section";
import { BookingCheck } from "@/components/booking-check";
import { SlotFields } from "@/components/slot-fields";
import { bookingNo, depositStatus, phoneText } from "@/lib/booking";
import { appointmentStatus, dateOf, loadClinicians, timeOf } from "@/lib/clinic";
import { date, money, personName, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { getSettings } from "@/lib/org";
import { rows } from "@corex/product/queries";
import { FRONT_DESK, PATIENT_LIST } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { cancelAppointment, checkIn, rescheduleAppointment } from "../actions";

export const metadata: Metadata = { title: "Appointment" };

export default async function AppointmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string; patient?: string; linked?: string; change?: string }>;
}) {
  const { supabase, member } = await requireRoles(PATIENT_LIST);
  const [{ id }, search] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const settings = await getSettings();
  const tz = settings.timezone;
  const appointment = await supabase
    .from("appointments")
    .select(
      "id, starts_at, duration_minutes, clinician_id, reason, status, cancel_reason, created_at, patients(id, patient_number, first_name, middle_name, last_name), bookings(id, number, full_name, phone, date_of_birth, services(name, online_name), deposits(id, amount_minor, currency, status, returned_at, created_at))",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!appointment) notFound();
  const clinicians = await loadClinicians(supabase);
  const s = appointmentStatus(appointment.status);
  const p = appointment.patients;
  const editable = memberHas(member, FRONT_DESK) && appointment.status === "booked";
  const clinician =
    clinicians.find((c) => c.id === appointment.clinician_id)?.name ?? "Former doctor";
  const booking = appointment.bookings;
  const deposit = booking?.deposits
    .toSorted((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .at(0);

  return (
    <>
      <PageHeader
        title={`Appointment for ${p ? personName(p) : (booking?.full_name ?? "a patient")}`}
        description={`${formatDateTime(appointment.starts_at, tz)} · ${appointment.duration_minutes} minutes · ${clinician}`}
        actions={<Badge variant={s.variant}>{s.label}</Badge>}
      />
      <div className="flex max-w-3xl flex-col gap-10">
        {search.linked && p ? (
          <Alert tone="success" className="-mb-4">
            The booking is on the record of {personName(p)} now.
          </Alert>
        ) : null}
        <dl className="grid gap-3 rounded-xl border border-border bg-background p-5 sm:grid-cols-2">
          <div>
            <dt className="text-sm font-semibold text-muted">Patient</dt>
            <dd>
              {p ? (
                <Link
                  className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                  href={`/patients/${p.id}`}
                >
                  {personName(p)} ({p.patient_number})
                </Link>
              ) : (
                "Not checked yet"
              )}
              {editable && booking && p && !search.change ? (
                <Link
                  className="ml-3 inline-flex min-h-11 items-center font-semibold text-primary underline"
                  href={`/appointments/${id}?change=1#who`}
                >
                  Not this patient?
                </Link>
              ) : null}
            </dd>
          </div>
          <div>
            <dt className="text-sm font-semibold text-muted">Reason</dt>
            <dd>{appointment.reason ?? "-"}</dd>
          </div>
          {booking ? (
            <>
              <div>
                <dt className="text-sm font-semibold text-muted">Booked online</dt>
                <dd>
                  {bookingNo(booking.number)}, {booking.full_name}
                  {booking.date_of_birth ? `, born ${date(booking.date_of_birth, "UTC")}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-semibold text-muted">Phone</dt>
                <dd>{phoneText(booking.phone)}</dd>
              </div>
              {deposit ? (
                <div>
                  <dt className="text-sm font-semibold text-muted">Deposit</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    {money(deposit.amount_minor, deposit.currency)}
                    <Badge
                      variant={
                        deposit.returned_at ? "neutral" : depositStatus(deposit.status).variant
                      }
                    >
                      {deposit.returned_at ? "Given back" : depositStatus(deposit.status).label}
                    </Badge>
                  </dd>
                </div>
              ) : null}
            </>
          ) : null}
          {appointment.cancel_reason ? (
            <div>
              <dt className="text-sm font-semibold text-muted">Cancelled because</dt>
              <dd>{appointment.cancel_reason}</dd>
            </div>
          ) : null}
        </dl>
        {editable && booking && (!p || search.change || search.patient || search.q) ? (
          <BookingCheck
            db={supabase}
            booking={booking}
            appointmentId={id}
            q={search.q}
            chosen={isUuid(search.patient) ? search.patient : undefined}
            timezone={tz}
          />
        ) : null}
        {editable ? (
          <>
            <div className="flex flex-wrap gap-2">
              {p ? (
                <ConfirmAction
                  action={checkIn}
                  fields={{ id }}
                  triggerLabel="Check in"
                  triggerVariant="accent"
                  triggerSize="md"
                  title="Check in this patient?"
                  description="They join the queue for their doctor."
                  confirmLabel="Check in"
                  variant="primary"
                />
              ) : null}
              <ConfirmAction
                action={cancelAppointment}
                fields={{ id }}
                triggerLabel="Cancel appointment"
                triggerSize="md"
                title="Cancel this appointment?"
                description="It stays in the patient's history with your reason."
                confirmLabel="Cancel appointment"
                reasonLabel="Reason"
              />
            </div>
            <Section title="Reschedule" id="reschedule">
              <ActionForm
                action={rescheduleAppointment}
                resetOnSuccess={false}
                aria-label="Reschedule"
                className="rounded-xl border border-border bg-background p-5"
              >
                <input type="hidden" name="id" value={id} />
                <SlotFields
                  clinicians={clinicians}
                  today={todayIso(tz)}
                  defaults={{
                    clinician_id: appointment.clinician_id,
                    date: dateOf(appointment.starts_at, tz),
                    time: timeOf(appointment.starts_at, tz),
                    duration_minutes: appointment.duration_minutes,
                  }}
                />
                <div>
                  <SubmitButton>Move appointment</SubmitButton>
                </div>
              </ActionForm>
            </Section>
          </>
        ) : null}
      </div>
    </>
  );
}
