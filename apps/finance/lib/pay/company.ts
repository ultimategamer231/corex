// The connection point for paying: a company that sends the money is put behind `PayCompany`. Today there is only
// a pretend one, for the tests. A real one needs a contract and the owner of Corex (docs/finance-plan.md, F14).
// Corex never holds the money: the company moves it from the client's own account. Server only.
import { must } from "@corex/product/errors";
import { z } from "zod";
import { canSeal, unseal } from "../bank/seal";
import type { FinanceDb } from "../supabase";
import type { Transfer } from "./file";

/** What the company says about one transfer. `sent`: it does not know yet. */
const answer = z.object({
  transfers: z
    .array(
      z.object({
        id: z.uuid(),
        state: z.enum(["sent", "paid", "failed"]),
        reference: z.string().max(80).nullable().default(null),
        reason: z.string().max(300).nullable().default(null),
      }),
    )
    .max(500),
});
export type PayAnswer = z.infer<typeof answer>["transfers"][number];
/** Never what the company answered: it could hold the key (FIN-62). */
export class PayTrouble extends Error {}

type PayCompany = {
  id: string;
  name: string;
  /**
   * Sends the transfers and says how each one stands. Every transfer has its own id, and the company pays an id
   * once: asking again after a lost answer is safe.
   */
  send: (key: string, transfers: readonly Transfer[]) => Promise<PayAnswer[]>;
};

/** Only on the computer that runs the tests: any other address is ignored. */
function pretendAddress(): string | null {
  const url = process.env.PAY_PRETEND_URL ?? "";
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url) ? url : null;
}
const pretend = (address: string): PayCompany => ({
  id: "pretend",
  name: "Pretend payments",
  async send(key, transfers) {
    try {
      const response = await fetch(`${address}/transfers`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          transfers: transfers.map((t) => ({
            id: t.item_id,
            kind: t.kind,
            company: t.company,
            branch: t.branch,
            holder: t.holder,
            number: t.number,
            amount_minor: t.amount_minor,
            currency: t.currency,
            reference: t.reference,
          })),
        }),
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new PayTrouble();
      return answer.parse(await response.json()).transfers;
    } catch {
      throw new PayTrouble();
    }
  },
});

/** The companies a client can connect. Never in a demo, and never without a place to keep the key. */
export function payCompanies(): PayCompany[] {
  const address = pretendAddress();
  if (process.env.DEMO_MODE === "true" || !canSeal() || !address) return [];
  return [pretend(address)];
}
/** The key of a payment company opens as nothing else, not even as the key of the bank of the same account. */
export const paySeal = (account: string) => `pay:${account}`;

/**
 * Sends an approved run, or asks again how it stands. `db` is the person who pressed the button: the database
 * checks the approval, the payment details and that no file was made, and marks everything as sent before the
 * company hears of it. Only answers about transfers of this run count.
 */
export async function tellCompany(
  db: FinanceDb,
  admin: FinanceDb,
  run: { id: string; account_id: string },
): Promise<PayAnswer[]> {
  const { data: known } = await admin
    .rpc("payment_connection_of", { p_run_id: run.id })
    .maybeSingle();
  const company = payCompanies().find((c) => c.id === known?.company);
  const key = known ? unseal(known.cipher, paySeal(run.account_id)) : null;
  if (!company || key === null) throw new PayTrouble();
  const data = must(await db.rpc("send_payment_run", { p_id: run.id }));
  const ids = new Set(data.map((t) => t.item_id));
  const answers = (await company.send(key, data)).filter((a) => ids.has(a.id));
  const said = answers.flatMap(({ state, ...a }) =>
    state === "sent" ? [] : [{ ...a, paid: state === "paid" }],
  );
  // Written down by the server, so that nobody can call a transfer failed while it is on its way.
  if (said.length > 0) {
    const { error } = await admin.rpc("company_answered", { p_run_id: run.id, p_answers: said });
    must({ data: true, error });
  }
  return answers;
}
