import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminDb } from "./supabase";

const { sendPush, deliverEmail } = vi.hoisted(() => ({
  sendPush: vi.fn(() => Promise.resolve()),
  deliverEmail: vi.fn(() => Promise.resolve({ status: "sent" })),
}));
vi.mock("./push", () => ({ sendPush }));
vi.mock("./invoice-email", () => ({}));
vi.mock("./email", () => ({ deliverEmail, simpleEmailHtml: () => "" }));

import { runDailyJob } from "./daily-job";

const calls: string[] = [];
/** The database: every function works except the ones in `broken`. */
function service(broken: string[]) {
  return {
    rpc: (name: string) => {
      calls.push(name);
      if (broken.includes(name)) return Promise.resolve({ data: null, error: { message: name } });
      const data = {
        daily_job: { run_id: "1", summary: {}, renewals: [], reminders: [] },
        attention_items: [{}],
        tools_unused: [{ id: "p1", name: "Mary", email: "mary@example.com" }],
      }[name];
      return Promise.resolve({ data: data ?? 0, error: null });
    },
  } as unknown as AdminDb;
}

describe("the daily job", () => {
  beforeEach(() => {
    calls.length = 0;
    sendPush.mockClear();
    deliverEmail.mockClear();
  });

  it("tells the team first when old details could not be removed, then reports the failure", async () => {
    for (const broken of ["purge_stale_leads", "purge_hub_buyers", "tools_clean_up"]) {
      sendPush.mockClear();
      await expect(runDailyJob(service([broken]), "schedule")).rejects.toThrow(broken);
      expect(sendPush, broken).toHaveBeenCalledOnce();
    }
  });

  it("warns unused accounts of Corex Tools once, and only when the email went out", async () => {
    await runDailyJob(service([]), "schedule");
    expect(deliverEmail).toHaveBeenCalledOnce();
    expect(calls).toContain("tools_warned");
    calls.length = 0;
    deliverEmail.mockResolvedValueOnce({ status: "failed" });
    await runDailyJob(service([]), "schedule");
    expect(calls).not.toContain("tools_warned");
  });

  it("removes both kinds of old details every day", async () => {
    await expect(runDailyJob(service([]), "schedule")).resolves.toMatchObject({ runId: "1" });
    expect(calls).toEqual(expect.arrayContaining(["purge_stale_leads", "purge_hub_buyers"]));
  });
});
