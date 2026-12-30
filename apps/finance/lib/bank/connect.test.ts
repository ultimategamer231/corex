// @vitest-environment node
// The key of a bank stays on the server and in no message (FIN-62).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FinanceDb } from "../supabase";
import { companies, fetchLines } from "./connect";
import { canSeal, seal, unseal } from "./seal";

const KEY = "sk-very-secret-key-of-a-bank";
const ACCOUNT = "0b8b2a3e-4a55-4f53-9d53-111111111111";
beforeEach(() => {
  vi.stubEnv("BANK_KEYS_SECRET", "a".repeat(40));
  vi.stubEnv("BANK_PRETEND_URL", "http://localhost:4999");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the access key", () => {
  it("is encrypted, opens only for its account, and not after a change", () => {
    const sealed = seal(KEY, ACCOUNT);
    expect(sealed).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(sealed).not.toContain(KEY);
    expect(Buffer.from(sealed.split(".")[3] ?? "", "base64url").toString()).not.toContain("secret");
    expect(seal(KEY, ACCOUNT)).not.toBe(sealed);
    expect(unseal(sealed, ACCOUNT)).toBe(KEY);
    expect(unseal(sealed, "another account")).toBeNull();
    // One byte of the text itself. (The last letter can hold no data, so changing it proves nothing.)
    const parts = sealed.split(".");
    const data = Buffer.from(parts[3] ?? "", "base64url");
    data[0] = (data[0] ?? 0) ^ 1;
    expect(
      unseal([...parts.slice(0, 3), data.toString("base64url")].join("."), ACCOUNT),
    ).toBeNull();
    expect(unseal("nonsense", ACCOUNT)).toBeNull();
    vi.stubEnv("BANK_KEYS_SECRET", "b".repeat(40));
    expect(unseal(sealed, ACCOUNT)).toBeNull();
    vi.stubEnv("BANK_KEYS_SECRET", "short");
    expect(canSeal()).toBe(false);
    expect(() => seal(KEY, ACCOUNT)).toThrow("missing");
  });

  it("no company in a demo, without the setting, or at an address that is not this computer", () => {
    expect(companies().map((c) => c.id)).toEqual(["pretend"]);
    for (const [name, value] of [
      ["DEMO_MODE", "true"],
      ["BANK_KEYS_SECRET", ""],
      ["BANK_PRETEND_URL", "https://example.com"],
      ["BANK_PRETEND_URL", "http://localhost.example.com:80"],
    ] as const) {
      vi.stubEnv(name, value);
      expect(companies(), `${name} ${value}`).toEqual([]);
      vi.unstubAllEnvs();
      vi.stubEnv("BANK_KEYS_SECRET", "a".repeat(40));
      vi.stubEnv("BANK_PRETEND_URL", "http://localhost:4999");
    }
  });
});

describe("asking a bank", () => {
  const calls: [string, Record<string, unknown>][] = [];
  const admin = (last: string | null) =>
    ({
      rpc: (name: string, args: Record<string, unknown>) => {
        calls.push([name, args]);
        const data =
          name === "connections_to_ask"
            ? [
                {
                  id: "c1",
                  account_id: ACCOUNT,
                  company: "pretend",
                  cipher: seal(KEY, ACCOUNT),
                  last_day: last,
                  currency: "USD",
                },
              ]
            : { new: 1 };
        return Promise.resolve({ data, error: null });
      },
    }) as unknown as FinanceDb;
  beforeEach(() => void calls.splice(0));

  it("sends the key in the header only, and asks some days again", async () => {
    const ask = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({
        opening: 5,
        lines: [{ id: "1", day: "2027-01-02", amount: -10, text: "X" }],
      }),
    );
    vi.stubGlobal("fetch", ask);
    expect(await fetchLines(admin("2027-01-11"))).toEqual([
      { account: ACCOUNT, fresh: 1, trouble: null },
    ]);
    const [url, init] = ask.mock.calls[0] ?? [];
    expect(url).toBe("http://localhost:4999/lines?currency=USD&from=2027-01-01");
    expect(init?.headers).toEqual({ Authorization: `Bearer ${KEY}` });
    expect(calls.map(([name]) => name)).toEqual([
      "connections_to_ask",
      "take_statement",
      "connection_asked",
    ]);
    expect(JSON.stringify(calls)).not.toContain(KEY);
  });

  it.each([
    ["refused", async () => new Response(`Bad key ${KEY}`, { status: 401 })],
    ["no_answer", async () => new Response(KEY, { status: 500 })],
    ["no_answer", async () => Promise.reject(new Error(`cannot reach ${KEY}`))],
    ["lines", async () => Response.json({ lines: [{ day: "x" }], key: KEY })],
  ] as const)("says only %s, never the key", async (trouble, reply) => {
    vi.stubGlobal("fetch", vi.fn(reply));
    expect(await fetchLines(admin(null))).toEqual([{ account: ACCOUNT, fresh: 0, trouble }]);
    expect(calls.at(-1)).toEqual(["connection_asked", { p_id: "c1", p_problem: trouble }]);
    expect(JSON.stringify(calls)).not.toContain(KEY);
  });
});
