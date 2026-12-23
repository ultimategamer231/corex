"use server";

import { SyncError } from "@corex/core/offline/server";
import type { SyncResponse } from "@corex/core/offline/transport";
import { dbMessage } from "@corex/product/errors";
import { orNull } from "@/lib/action";
import { product } from "@/lib/product";
import { DOOR } from "@/lib/roles";
import { checkInSchema, guestSchema } from "@/lib/schemas";

type Answer = { data: string | null; error: Parameters<typeof dbMessage>[0] | null };
const stored = ({ data, error }: Answer) => {
  if (error) throw new SyncError(dbMessage(error));
  return data === "created" ? "created" : "exists";
};

/** Stores one check-in or guest saved on an usher's phone (CHU-01, CHU-02). */
export async function syncOutbox(form: FormData): Promise<SyncResponse> {
  return product.receiveSync(
    form,
    ({ supabase, allowed, parse }) => ({
      check_ins: async ({ payload }) => {
        allowed(DOOR);
        const d = parse(checkInSchema, payload);
        return stored(
          await supabase.rpc("check_in", {
            p_service: d.service,
            p_member: d.member,
            p_at: d.at,
            p_method: d.method,
          }),
        );
      },
      guests: async ({ payload }) => {
        allowed(DOOR);
        const d = parse(guestSchema, payload);
        return stored(
          await supabase.rpc("save_guest", {
            p_id: d.id,
            p_service: d.service,
            p_name: d.name,
            p_phone: orNull(d.phone),
            p_invited_by: orNull(d.invited_by || null),
            p_invited_by_member: orNull(d.invited_by_member),
            p_visit: d.visit,
            p_prayer: d.prayer,
            p_membership: d.membership,
            p_at: d.at,
          }),
        );
      },
    }),
    { revalidate: false },
  );
}
