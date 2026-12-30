import { z } from "zod";
import { must } from "@/lib/action";
import { loadLists, markOf } from "@/lib/books/lists-server";
import { answer, askedByDevice, deviceGone } from "@/lib/books/server";
import { contactAnswer } from "@/lib/books/work";

const ask = z.object({
  /** How the copy opens on this device, for the list of the Owner. */
  opensWith: z.enum(["finger", "password", "pin"]).nullable(),
  /** The browser threw its storage away: this goes on as a new device (FIN-18). */
  lost: z.boolean(),
  waiting: z.record(
    z.uuid(),
    z.object({ count: z.number().int().nonnegative(), oldest: z.iso.datetime() }),
  ),
  /** The last number of the one series that this device gave, when it holds it. */
  single: z.number().int().nonnegative().nullable(),
  /** Which lists it has; null when it needs none now. */
  lists: z.string().max(40).nullable(),
});
const taken = z.object({ mine: z.boolean(), last: z.number().nullish() });

/** A device says that it is there, and hears what changed for it and this person. */
export async function POST(request: Request): Promise<Response> {
  return askedByDevice(
    request,
    ask,
    async ({ body, session, secret }) => {
      const { supabase } = session;
      const contact = await supabase.rpc("device_contact", {
        p_secret: secret,
        p: {
          ...(body.opensWith ? { opens_with: body.opensWith } : {}),
          ...(body.lost ? { lost: true } : {}),
          waiting: body.waiting,
        },
      });
      if (deviceGone(contact.error)) return answer(null, 410);
      const device = contactAnswer.parse(must(contact));
      if (device.state === "asked") return answer(device);
      if (device.holds) {
        // The numbers of drafts that wait are given now, before the device goes on alone.
        const numbers = taken.parse(
          must(
            await supabase.rpc("take_numbers", {
              p_secret: secret,
              p_last: body.lost ? 0 : (body.single ?? 0),
            }),
          ),
        );
        device.holds = numbers.mine;
        device.single = numbers.last ?? null;
      }
      if (body.lists !== null) {
        const lists = await loadLists(session);
        device.listsMark = markOf(lists);
        if (device.listsMark !== body.lists) device.lists = lists;
      }
      return answer(device);
    },
    { writes: false },
  );
}
