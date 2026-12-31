// What the forms about things to keep send (FIN-55, FIN-109, FIN-110).
import { optionalText } from "@corex/product/fields";
import { z } from "zod";
import { words } from "@/words";
import { rateDivides, rateText } from "./rates";
import { day } from "./sale-schema";

const E = words.things.errors;
const name = z.string({ error: E.name }).trim().min(1, E.name).max(160);
const text = (most: number) => optionalText.pipe(z.string().max(most).nullable());
const amount = z.string().trim().max(24).default("");
const branch = z
  .union([z.literal(""), z.uuid()])
  .optional()
  .transform((v) => v || null);
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, E.first);

const about = { name, code: text(60), place: text(120), note: text(1000), branch };

export const thingSchema = z
  .object({
    id: z.uuid(),
    source: z.string({ error: E.source }).min(1, E.source).max(200),
    ...about,
    cost: amount,
    bought_on: day(E.day),
    loses: z.enum(["yes", "no"]),
    long: z.string().trim().max(4).optional(),
    unit: z.enum(["years", "months"]).default("years"),
    end: amount,
    first: z.string().optional(),
    before: amount,
  })
  .transform((v, ctx) => {
    if (v.loses === "no") return { ...v, months: null, first: null };
    const long = Number(v.long);
    const months = long * (v.unit === "years" ? 12 : 1);
    if (!Number.isInteger(months) || months < 1 || months > 1200)
      ctx.addIssue({ code: "custom", path: ["long"], message: E.long });
    const first = month.safeParse(v.first);
    if (!first.success) ctx.addIssue({ code: "custom", path: ["first"], message: E.first });
    return { ...v, months, first: `${v.first}-01` };
  });

export const changeThingSchema = z.object({
  id: z.uuid(),
  ...about,
  end: amount,
  months: z
    .string()
    .trim()
    .default("")
    .refine((v) => v === "" || (/^\d{1,4}$/.test(v) && Number(v) >= 1 && Number(v) <= 1200), E.long)
    .transform((v) => (v === "" ? null : Number(v))),
  revision: z.coerce.number().int(),
});

export const leaveSchema = z
  .object({
    id: z.uuid(),
    money_id: z.uuid(),
    what: z.enum(["sold", "gone"], { error: E.what }),
    day: day(E.day),
    paid: z.enum(["now", "later"]).default("later"),
    amount,
    account: z.union([z.literal(""), z.uuid()]).default(""),
    party_id: z.string().default(""),
    party_name: text(120),
    reference: text(80),
    reason: text(500),
    fx_rate: rateText,
    fx_divides: rateDivides,
  })
  .superRefine((v, ctx) => {
    if (v.what === "gone" && !v.reason)
      ctx.addIssue({ code: "custom", path: ["reason"], message: E.reason });
    if (v.what === "sold" && v.paid === "now" && !v.account)
      ctx.addIssue({ code: "custom", path: ["account"], message: E.account });
  });
