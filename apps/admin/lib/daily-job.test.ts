import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminDb } from "./supabase";

const { sendPush } = vi.hoisted(() => ({ sendPush: vi.fn(() => Promise.resolve()) }));
vi.mock("./push", () => ({ sendPush }));
vi.mock("./invoice-email", () => ({}));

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
      }[name];
      return Promise.resolve({ data: data ?? 0, error: null });
    },
  } as unknown as AdminDb;
}

describe("the daily job", () => {
  beforeEach(() => {
    calls.length = 0;
    sendPush.mockClear();
  });

  it("tells the team first when old details could not be removed, then reports the failure", async () => {
    for (const broken of ["purge_stale_leads", "purge_hub_buyers"]) {
      sendPush.mockClear();
      await expect(runDailyJob(service([broken]), "schedule")).rejects.toThrow(broken);
      expect(sendPush, broken).toHaveBeenCalledOnce();
    }
  });

  it("removes both kinds of old details every day", async () => {
    await expect(runDailyJob(service([]), "schedule")).resolves.toMatchObject({ runId: "1" });
    expect(calls).toEqual(expect.arrayContaining(["purge_stale_leads", "purge_hub_buyers"]));
  });
});
