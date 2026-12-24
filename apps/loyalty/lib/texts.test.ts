import { describe, expect, it } from "vitest";
import type { DueMessage } from "./messages";
import { readOptions } from "./options";
import type { SmsSender } from "@corex/product/sms";
import type { LoyaltyDb } from "./supabase";
import { sendAllTexts } from "./texts";

const due = (guest_id: string): DueMessage => ({
  guest_id,
  name: guest_id,
  phone: `+231${guest_id}`,
  code: "AB-1234",
  stop_token: "s",
  kind: "miss_you",
  reward_id: null,
  reward_kind: null,
  percent: null,
  amount_minor: null,
  item: null,
  reward_code: null,
  valid_until: null,
  last_visit: "2026-11-01",
});

/** The three calls `sendAllTexts` makes, answered from memory. */
function database(rows: DueMessage[], failures: string[], taken: string[] = []) {
  const steps: string[] = [];
  const query = (data: unknown) => {
    const step: Record<string, unknown> = {
      then: (done: (r: unknown) => unknown) => Promise.resolve({ data, error: null }).then(done),
    };
    for (const name of ["select", "eq", "gte", "order", "limit"]) step[name] = () => step;
    return step;
  };
  const db = {
    rpc(name: string, args: { p_guest: string }) {
      if (name === "messages_due_rows") return query(rows);
      if (taken.includes(args.p_guest)) {
        return Promise.resolve({ data: null, error: { code: "23505", message: "already sent" } });
      }
      steps.push(`log ${args.p_guest}`);
      return Promise.resolve({ data: `id-${args.p_guest}`, error: null });
    },
    from: () => ({
      ...query(failures.map((guest_id) => ({ guest_id }))),
      update: ({ status }: { status: string }) => ({
        eq: (_: string, id: string) => {
          steps.push(`${status} ${id}`);
          return Promise.resolve({ error: null });
        },
      }),
    }),
  };
  return { db: db as unknown as LoyaltyDb, steps };
}

const business = {
  options: readOptions({}),
  orgName: "Corex",
  currency: "USD" as const,
  today: "2026-12-23",
};

describe("the daily text messages", () => {
  it("writes each one down before sending, and leaves failing numbers alone", async () => {
    const { db, steps } = database(
      [due("a"), due("b"), due("c"), due("d")],
      ["c", "c", "c", "a"],
      ["d"],
    );
    const sender: SmsSender = {
      address: "https://card.example.com",
      send: (to) => {
        steps.push(`send ${to.slice(4)}`);
        return Promise.resolve(to.endsWith("b") ? "failed" : "sent");
      },
    };
    await expect(sendAllTexts(db, sender, business)).resolves.toEqual({
      sent: 1,
      failed: 1,
      left: 0,
    });
    expect(steps.filter((s) => s.endsWith("a"))).toEqual(["log a", "send a"]);
    expect(steps.filter((s) => s.endsWith("b"))).toEqual(["log b", "send b", "failed id-b"]);
    // Three failures this month, and one someone else just sent.
    expect(steps.join()).not.toMatch(/send [cd]/);
  });
});
