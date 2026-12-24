import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PatientFields } from "@/components/patient-fields";
import { PendingRecords } from "@/components/pending";
import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { bookingNo, splitName } from "@/lib/booking";
import { getSettings } from "@/lib/org";
import { FRONT_DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { registerPatient } from "../actions";

export const metadata: Metadata = { title: "Register patient" };

export default async function NewPatientPage({
  searchParams,
}: {
  searchParams: Promise<{ booking?: string }>;
}) {
  const { supabase } = await requireRoles(FRONT_DESK);
  const settings = await getSettings();
  const { booking: from } = await searchParams;
  // Somebody who booked online and is not a patient yet: what they typed is filled in.
  const booking = isUuid(from)
    ? await supabase
        .from("bookings")
        .select("id, number, full_name, phone, date_of_birth")
        .eq("id", from)
        .is("patient_id", null)
        .maybeSingle()
        .then(rows)
    : null;
  const name = booking ? splitName(booking.full_name) : null;
  return (
    <>
      <PageHeader
        title="Register patient"
        description={
          booking
            ? `${booking.full_name} booked online (${bookingNo(booking.number)}). Check what they typed and add the rest. The booking goes to the new record when you save.`
            : "The patient number is given when you save. Possible duplicates are flagged for review. Without a connection, the patient is kept on this device and registered when you are back online."
        }
      />
      <div className="mb-6 max-w-3xl">
        <PendingRecords table="patients" label="Waiting to sync" />
      </div>
      <ActionForm
        action={registerPatient}
        // A booking needs the center's own list of appointments, so this one needs internet.
        offline={booking ? undefined : "patients"}
        resetOnSuccess={false}
        aria-label="Register patient"
        className="max-w-3xl rounded-xl border border-border bg-background p-5"
      >
        <input type="hidden" name="id" value={crypto.randomUUID()} />
        {booking ? <input type="hidden" name="booking" value={booking.id} /> : null}
        <PatientFields
          today={todayIso(settings.timezone)}
          p={
            booking && name
              ? {
                  first_name: name.first,
                  last_name: name.last,
                  phone: booking.phone,
                  date_of_birth: booking.date_of_birth,
                }
              : undefined
          }
        />
        <div>
          <SubmitButton variant="accent" pendingLabel="Registering...">
            Register patient
          </SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
