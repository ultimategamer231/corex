// The guest in a form: somebody chosen, or a new one (components/guest-picker.tsx).
import { z } from "zod";
import { must, orNull } from "./action";
import { tidyName } from "./names";
import { checkbox, optionalPhone } from "./schemas";
import type { HotelDb } from "./supabase";

export const guestFields = {
  guest_id: z
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
  new_guest_id: z.uuid(),
  company: z
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
  name: z
    .string()
    .trim()
    .max(120, "Use at most 120 characters")
    .transform((v) => (v ? tidyName(v) : v)),
  phone: optionalPhone,
  messages_ok: checkbox,
};
type GuestFields = {
  guest_id?: string;
  new_guest_id: string;
  name: string;
  phone: string | null;
  messages_ok: boolean;
};

export const needsName = (d: { guest_id?: string; name: string }) => Boolean(d.guest_id ?? d.name);
export const NAME_NEEDED = { path: ["name"], message: "Enter the name of the guest" };
/** A company named its people, so nobody is written down here for it. */
export const knownForCompany = (d: { guest_id?: string; company?: string }) =>
  !d.company || Boolean(d.guest_id);
export const WHO_NEEDED = { path: ["guest_id"], message: "Choose who comes" };

/** The guest somebody chose, or a new one with the id the form made. */
export async function guestOf(supabase: HotelDb, d: GuestFields): Promise<string> {
  if (d.guest_id) return d.guest_id;
  return must(
    await supabase.rpc("save_guest", {
      p_id: d.new_guest_id,
      p_name: d.name,
      p_phone: orNull(d.phone),
      p_email: "",
      p_note: "",
      p_messages: d.messages_ok,
    }),
  );
}
