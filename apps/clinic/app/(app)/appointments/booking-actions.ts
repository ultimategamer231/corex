"use server";

import { smsSender } from "@corex/product/sms";
import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ActionError, must, runAction, uuid } from "@/lib/action";
import { getFeatures } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { FRONT_DESK } from "@/lib/roles";
import { getAdminSupabase } from "@/lib/supabase";
import { sendReminder } from "@/lib/texts";

/** Reception says who booked online; only then the patient can be checked in (CLN-10). */
export async function linkBooking(_p: FormState, formData: FormData): Promise<FormState> {
  let to: string | null = null;
  const result = await runAction(
    formData,
    {
      roles: FRONT_DESK,
      schema: z.object({ booking: uuid(), patient: uuid("the patient"), appointment: uuid() }),
      revalidate: ["/appointments", "/deposits", "/"],
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("link_booking", { p_booking_id: d.booking, p_patient_id: d.patient }),
      );
      to = `/appointments/${d.appointment}?linked=1`;
    },
  );
  if (to && result.status === "success") redirect(to);
  return result;
}

const reminder = z.object({ appointment: uuid() });

/** Notes that a reminder was opened in WhatsApp, or skipped. */
export async function logReminder(formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: FRONT_DESK,
      schema: reminder.extend({ status: z.enum(["sent", "skipped"]) }),
      revalidate: ["/appointments"],
    },
    async (d, { supabase }) => {
      const { on } = await getFeatures();
      must(
        await supabase.rpc("log_reminder", {
          p_appointment_id: d.appointment,
          // Skipping counts for both ways, so it works with either one switched on.
          p_channel: d.status === "skipped" && !on.has("whatsapp_reminders") ? "sms" : "whatsapp",
          p_status: d.status,
        }),
      );
      return d.status === "sent" ? "Noted as sent." : "Skipped.";
    },
  );
}

/** Sends one reminder now through the client's own SMS account. */
export async function textReminder(formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: FRONT_DESK, schema: reminder, revalidate: ["/appointments"], demoBlocked: true },
    async (d, { supabase, member }) => {
      const sender = smsSender();
      if (!sender) throw new ActionError("SMS is not connected.");
      const { orgName, phone, timezone } = await getSettings();
      const row = must(await supabase.rpc("reminders_due")).find(
        (r) => r.appointment_id === d.appointment,
      );
      const result = row
        ? await sendReminder(
            getAdminSupabase(),
            sender,
            row,
            { orgName, phone, timezone },
            member.userId,
          )
        : null;
      if (!result) throw new ActionError("This reminder was already sent.");
      if (result === "failed")
        throw new ActionError("The SMS provider did not accept this message. Try WhatsApp.");
      return "Reminder sent.";
    },
  );
}
