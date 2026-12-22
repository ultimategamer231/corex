import { describe, expect, it, vi } from "vitest";
import { notifyPhones } from "./notify";

const env = {
  LEAD_NOTIFY_URL: "https://admin.corexlr.com/api/notify/lead",
  LEAD_NOTIFY_SECRET: "a-secret",
};

describe("notifyPhones", () => {
  it("sends only the lead's id, with the shared secret", async () => {
    const fetcher = vi.fn(() => Promise.resolve(Response.json({ ok: true })));
    expect(await notifyPhones("lead-1", env, fetcher as unknown as typeof fetch)).toBe(true);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(env.LEAD_NOTIFY_URL);
    expect(init.body).toBe('{"leadId":"lead-1"}');
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer a-secret");
  });

  it("does nothing until it is set up, and never throws", async () => {
    const fetcher = vi.fn(() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    expect(await notifyPhones("lead-1", {}, fetcher)).toBe(false);
    expect(await notifyPhones(null, env, fetcher)).toBe(false);
    expect(await notifyPhones("lead-1", { ...env, LEAD_NOTIFY_URL: "http://admin" }, fetcher)).toBe(
      false,
    );
    expect(fetcher).not.toHaveBeenCalled();
    expect(await notifyPhones("lead-1", env, fetcher)).toBe(false);
  });
});
