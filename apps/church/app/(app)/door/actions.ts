"use server";

import type { FormState } from "@corex/product/form-state";
import { rows } from "@corex/product/queries";
import { todayIso } from "@corex/product/format";
import { z } from "zod";
import { ActionError, must, requiredText, runAction, uuid } from "@/lib/action";
import { getSettings } from "@/lib/org";
import { DOOR } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** How many are in, counting the phones of the other ushers. */
export async function doorCounts(
  branch: string,
): Promise<Record<string, { members: number; guests: number }>> {
  const { supabase } = await requireRoles(DOOR);
  const services = rows(await supabase.rpc("door_services", { p_branch: branch }));
  return Object.fromEntries(services.map((s) => [s.id, { members: s.members, guests: s.guests }]));
}

export async function undoCheckIn(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: DOOR, schema: z.object({ service: uuid(), member: uuid() }) },
    async (d, { supabase }) => {
      must(await supabase.rpc("undo_check_in", { p_service: d.service, p_member: d.member }));
      return "Undone.";
    },
  );
}

/** A service nobody planned, for today. */
export async function startService(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: DOOR,
      schema: z.object({ id: z.uuid(), branch: uuid(), name: requiredText("the name", 60) }),
      revalidate: ["/door"],
    },
    async (d, { supabase }) => {
      const { timezone } = await getSettings();
      const today = todayIso(timezone);
      const time = new Intl.DateTimeFormat("en-GB", {
        timeZone: timezone,
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date());
      if (!/^\d\d:\d\d$/.test(time)) throw new ActionError("Please try again.");
      must(
        await supabase.rpc("save_service", {
          p_id: d.id,
          p_branch: d.branch,
          p_name: d.name,
          p_date: today,
          p_starts_at: time,
          // Everybody is expected on Sunday; another day is something extra.
          p_main: new Date(today).getUTCDay() === 0,
        }),
      );
      return "The service has started.";
    },
  );
}
