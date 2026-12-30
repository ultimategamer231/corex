// The connection point for banks and mobile money: a company that hands over the lines of an account is put
// behind `Company`. Today there is only a pretend one, for the tests; a real one comes when a client has one
// (docs/finance-plan.md, F9). Corex only reads lines, it never moves money. Server only.
import { z } from "zod";
import type { FinanceDb } from "../supabase";
import type { StatementLine } from "./columns";
import { canSeal, unseal } from "./seal";

/** What went wrong, in one word. Never what the company answered: it could hold the key (FIN-62). */
export type Trouble = "refused" | "no_answer" | "lines";
export class ConnectionTrouble extends Error {
  constructor(readonly trouble: Trouble) {
    super(`The bank connection failed: ${trouble}`);
  }
}
type Asked = { from: string | null; currency: string };
type Company = {
  id: string;
  name: string;
  ask: (key: string, asked: Asked) => Promise<{ opening: number | null; lines: StatementLine[] }>;
};

const answer = z.object({
  opening: z.number().int().nullable(),
  lines: z
    .array(
      z.object({
        id: z.string().max(200),
        day: z.iso.date(),
        amount: z.number().int(),
        text: z.string().max(500),
      }),
    )
    .max(5000),
});

/** Only on the computer that runs the tests: any other address is ignored. */
function pretendAddress(): string | null {
  const url = process.env.BANK_PRETEND_URL ?? "";
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url) ? url : null;
}
const pretend = (address: string): Company => ({
  id: "pretend",
  name: "Pretend bank",
  async ask(key, { from, currency }) {
    let response: Response;
    try {
      response = await fetch(
        `${address}/lines?${new URLSearchParams({ currency, from: from ?? "" })}`,
        {
          headers: { Authorization: `Bearer ${key}` },
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        },
      );
    } catch {
      throw new ConnectionTrouble("no_answer");
    }
    if (response.status === 401 || response.status === 403) throw new ConnectionTrouble("refused");
    if (!response.ok) throw new ConnectionTrouble("no_answer");
    const read = answer.safeParse(await response.json().catch(() => null));
    if (!read.success) throw new ConnectionTrouble("lines");
    return {
      opening: read.data.opening,
      lines: read.data.lines.map(({ id, day, amount, text }) => ({
        day,
        amount,
        text,
        reference: null,
        ref: id,
      })),
    };
  },
});

/** The companies a client can connect. Never in a demo, and never without a place to keep the key. */
export function companies(): Company[] {
  const address = pretendAddress();
  if (process.env.DEMO_MODE === "true" || !canSeal() || !address) return [];
  return [pretend(address)];
}

/**
 * Asks every connected bank for new lines, or the one of `account`. The days before the last line are asked
 * again: a bank sometimes adds one late, and a line that is known counts once (FIN-27).
 */
export async function fetchLines(
  admin: FinanceDb,
  { account, until = Infinity }: { account?: string; until?: number } = {},
): Promise<{ account: string; fresh: number; trouble: Trouble | null }[]> {
  if (companies().length === 0) return [];
  const { data, error } = await admin.rpc(
    "connections_to_ask",
    account ? { p_account_id: account } : {},
  );
  if (error) throw new Error("The connections could not be read");
  const done = [];
  for (const c of data) {
    if (Date.now() > until) break;
    let trouble: Trouble | null = null;
    let fresh = 0;
    try {
      const company = companies().find((x) => x.id === c.company);
      const key = unseal(c.cipher, c.account_id);
      if (!company || key === null) throw new ConnectionTrouble("refused");
      const from = c.last_day
        ? new Date(Date.parse(c.last_day) - 10 * 86_400_000).toISOString().slice(0, 10)
        : null;
      const { opening, lines } = await company.ask(key, { from, currency: c.currency });
      if (lines.length > 0) {
        const taken = await admin.rpc("take_statement", {
          p_id: crypto.randomUUID(),
          p_account_id: c.account_id,
          p: { source: `connection:${c.company}`, opening, lines },
        });
        if (taken.error) throw new ConnectionTrouble("lines");
        fresh = (taken.data as { new: number }).new;
      }
    } catch (problem) {
      if (!(problem instanceof ConnectionTrouble)) throw problem;
      trouble = problem.trouble;
    }
    await admin.rpc("connection_asked", { p_id: c.id, ...(trouble ? { p_problem: trouble } : {}) });
    done.push({ account: c.account_id, fresh, trouble });
  }
  return done;
}
