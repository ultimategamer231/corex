// What the church chose in Settings, read from `settings.config`. Anything missing or no
// longer valid falls back to the default, so a page never fails because of a setting.
import { z } from "zod";

const optionsSchema = z.object({
  /** The letters before each member number; the church's initials when not set. */
  member_prefix: z
    .string()
    .regex(/^[A-Z]{2,5}$/)
    .nullable()
    .catch(null)
    .default(null),
});

export type Options = z.infer<typeof optionsSchema>;

export function readOptions(config: unknown): Options {
  return optionsSchema.parse(typeof config === "object" && config ? config : {});
}
