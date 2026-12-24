// What the owner chose in Settings, read from `settings.config`. Anything missing or no
// longer valid falls back to the default, so a page never fails because of a setting.
import { z } from "zod";
import { BUSINESS, type BusinessKind, type Words } from "./business";

export const MESSAGE_KINDS = ["reward", "birthday", "miss_you"] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

/** The message texts; [words in brackets] are filled in per guest (lib/messages.ts). */
export const DEFAULT_WORDING: Record<MessageKind, string> = {
  reward: "Hi [name], your next [visit] to [business]: [reward]. Show code [code], [days].",
  birthday: "Happy birthday month, [name]! [reward] on us at [business]. Show code [code].",
  miss_you: "Hi [name], we miss you at [business]. Your stamp card is waiting for you.",
};

const wording = (kind: MessageKind) =>
  z.string().trim().min(1).max(400).catch(DEFAULT_WORDING[kind]).default(DEFAULT_WORDING[kind]);

const optionsSchema = z.object({
  business: z
    .enum(Object.keys(BUSINESS) as [BusinessKind, ...BusinessKind[]])
    .catch("restaurant")
    .default("restaurant"),
  google_review_url: z
    .url({ protocol: /^https$/ })
    .nullable()
    .catch(null)
    .default(null),
  assistant: z.boolean().catch(true).default(true),
  ratings: z.boolean().catch(true).default(true),
  invitations: z.boolean().catch(true).default(true),
  /** Text messages go out by themselves; works only once Corex connected SMS (packages/product/src/sms.ts). */
  sms_auto: z.boolean().catch(false).default(false),
  wording_reward: wording("reward"),
  wording_birthday: wording("birthday"),
  wording_miss_you: wording("miss_you"),
});

export type Options = z.infer<typeof optionsSchema> & { words: Words };

export function readOptions(config: unknown): Options {
  const known = optionsSchema.parse(typeof config === "object" && config ? config : {});
  return { ...known, words: BUSINESS[known.business] };
}
