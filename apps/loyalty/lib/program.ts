import { must } from "@corex/product/errors";
import { rows } from "@corex/product/queries";
import type { Step } from "./card";
import type { LoyaltyDb } from "./supabase";

export type Program = {
  card_size: number;
  min_bill_minor: number;
  stamps_per_day: number;
  reward_days: number;
  birthday_item: string | null;
  referral_item: string | null;
  steps: Step[];
};

/** The stamp card new guests get now. */
export async function currentProgram(db: LoyaltyDb): Promise<Program> {
  const program = must(
    await db.from("programs").select("*").order("version", { ascending: false }).limit(1).single(),
  );
  const steps = rows(
    await db.from("program_rewards").select("*").eq("program_id", program.id).order("visit_no"),
  );
  return { ...program, steps: steps as Step[] };
}
