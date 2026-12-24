// The stamp card editor's form, checked the same way on the page and on the server. The
// database checks it again (save_program).
import { z } from "zod";
import type { Step } from "./card";
import { amountField } from "./schemas";

export const CARD_SIZES = [5, 6, 8, 10, 12, 15, 20] as const;
export const REWARD_DAYS = [7, 14, 30, 60, 90, 180, 365] as const;

/** One reward as typed. Only the box for its kind is read. */
export type RewardDraft = {
  visit: string;
  kind: Step["kind"];
  percent: string;
  amount: string;
  item: string;
  max: string;
};

const whole = (min: number, max: number, message: string) =>
  z.coerce.number({ error: message }).int(message).min(min, message).max(max, message);
const money = amountField("Enter an amount, for example 5.00");
const optionalMoney = z
  .string()
  .trim()
  .transform((v) => v || null)
  .pipe(z.union([z.null(), money], { error: "Enter an amount, or leave it empty" }));
const item = z.string().trim().min(1, "Write what the guest gets").max(80, "Keep it short");

const draft = z.object({
  visit: z.string(),
  kind: z.enum(["percent", "amount", "item"]),
  percent: z.string(),
  amount: z.string(),
  item: z.string(),
  max: z.string(),
});

/** Turns a typed reward into a step, or says which box is wrong. */
export function readReward(
  typed: RewardDraft,
  cardSize: number,
): { step: Step } | { box: keyof RewardDraft; message: string } {
  const none = { percent: null, amount_minor: null, item: null, max_minor: null };
  const visit = whole(2, cardSize, `Choose a visit from 2 to ${cardSize}`).safeParse(typed.visit);
  if (!visit.success) return fail("visit", visit.error);
  const base = { ...none, visit_no: visit.data };
  if (typed.kind === "item") {
    const read = item.safeParse(typed.item);
    return read.success
      ? { step: { ...base, kind: "item", item: read.data } }
      : fail("item", read.error);
  }
  if (typed.kind === "amount") {
    const read = money.safeParse(typed.amount);
    return read.success
      ? { step: { ...base, kind: "amount", amount_minor: read.data } }
      : fail("amount", read.error);
  }
  const percent = whole(1, 100, "Enter 1 to 100").safeParse(typed.percent);
  if (!percent.success) return fail("percent", percent.error);
  const max = optionalMoney.safeParse(typed.max);
  if (!max.success) return fail("max", max.error);
  return { step: { ...base, kind: "percent", percent: percent.data, max_minor: max.data } };
}

function fail(box: keyof RewardDraft, error: z.ZodError) {
  return { box, message: error.issues[0]?.message ?? "Check this box" };
}

export const programSchema = z
  .object({
    card_size: whole(2, 20, "Choose the size of the card"),
    min_bill: z
      .string()
      .transform((v) => v.trim() || "0")
      .pipe(amountField("Enter an amount, or 0", { zero: true })),
    stamps_per_day: whole(1, 3, "Choose 1 to 3"),
    reward_days: whole(1, 365, "Choose 1 to 365 days"),
    birthday_item: z.string().trim().max(80, "Keep it short"),
    referral_item: z.string().trim().max(80, "Keep it short"),
    rewards: z.string().transform((v, ctx): RewardDraft[] => {
      try {
        const list = z.array(draft).min(1).max(20).safeParse(JSON.parse(v));
        if (list.success) return list.data;
      } catch {
        // Not JSON: the message below.
      }
      ctx.addIssue({ code: "custom", message: "Add at least one reward" });
      return z.NEVER;
    }),
  })
  .transform((v, ctx) => {
    const steps: Step[] = [];
    for (const typed of v.rewards) {
      const read = readReward(typed, v.card_size);
      if ("message" in read) {
        ctx.addIssue({ code: "custom", path: ["rewards"], message: read.message });
        return z.NEVER;
      }
      if (steps.some((s) => s.visit_no === read.step.visit_no)) {
        ctx.addIssue({
          code: "custom",
          path: ["rewards"],
          message: "Give each reward its own visit",
        });
        return z.NEVER;
      }
      steps.push(read.step);
    }
    steps.sort((a, b) => a.visit_no - b.visit_no);
    return { ...v, steps };
  });
