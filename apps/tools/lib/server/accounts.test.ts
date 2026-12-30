// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountsOff, signIn, startCode, whoIs } from "./accounts";
import { codeMail, sendCode } from "./mail";
import { LIMIT, fromOwnPage, isJob, jobs, readSmall, visitorOf } from "./requests";

const root = join(import.meta.dirname, "../..");
const files = (["app", "components", "content", "lib"] as const)
  .flatMap((folder) =>
    readdirSync(join(root, folder), { recursive: true, encoding: "utf8" }).map((f) =>
      join(folder, f),
    ),
  )
  .filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."))
  .map((name) => ({ name, text: readFileSync(join(root, name), "utf8") }));

type Call = { url: string; body: Record<string, unknown> };
let calls: Call[];
let replies: Record<string, unknown>;

beforeEach(() => {
  calls = [];
  replies = {};
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://db.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "a-key-that-is-only-for-this-test-0000");
  vi.stubEnv("RESEND_API_KEY", "mail-key");
  vi.stubEnv("EMAIL_FROM", "Corex Tools <no-reply@example.com>");
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : input.toString();
    calls.push({ url, body: JSON.parse(init?.body as string) as Record<string, unknown> });
    const reply = replies[url.split("/").at(-1) ?? ""];
    return Promise.resolve(
      reply instanceof Response ? reply : new Response(JSON.stringify(reply ?? null)),
    );
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const jobsOf = () => calls.map((c) => c.url.split("/").at(-1));

describe("ACC-02: one file touches the database, through tools_ functions only", () => {
  it("has one file with the database in it", () => {
    const touching = files.filter((f) => /@supabase|SUPABASE_|SERVICE_ROLE|corex_web/.test(f.text));
    expect(touching.map((f) => f.name)).toEqual(["lib/server/accounts.ts"]);
    const text = touching[0]?.text ?? "";
    const used = [...text.matchAll(/\.rpc\(\s*"(\w+)"/g)].map((m) => m[1] ?? "");
    expect(used.length).toBeGreaterThan(8);
    expect(used.filter((name) => !name.startsWith("tools_"))).toEqual([]);
    expect(text.match(/\.rpc\(/g)).toHaveLength(used.length);
    expect(text).not.toMatch(/\.(from|schema|storage|auth)\(|\.(storage|auth)\./);
  });

  it("is used by the account address alone, never by a page", () => {
    const users = files.filter((f) => /lib\/server\/|\.\/server\//.test(f.text));
    expect(users.map((f) => f.name)).toEqual(["app/api/account/[job]/route.ts"]);
  });
});

describe("TOOL-01: there is nowhere to send a document", () => {
  it("has one address that takes something, and no server actions", () => {
    const takes = files.filter(
      (f) =>
        /["']use server["']/.test(f.text) ||
        (/route\.tsx?$/.test(f.name) && /export\b[^;=]*\b(POST|PUT|PATCH|DELETE)\b/.test(f.text)),
    );
    expect(takes.map((f) => f.name)).toEqual(["app/api/account/[job]/route.ts"]);
  });

  it("refuses everything over 4 KB, whatever the sender says about its size", async () => {
    const post = (body: BodyInit, headers: Record<string, string> = {}) =>
      new Request("https://tools.example/api/account/me", {
        method: "POST",
        body,
        headers: { "content-type": "application/json", ...headers },
        duplex: "half",
      } as RequestInit);
    expect(LIMIT).toBe(4096);
    expect(await readSmall(post(`{"a":1}`))).toEqual({ a: 1 });
    const big = JSON.stringify({ a: "x".repeat(LIMIT) });
    expect(await readSmall(post(big))).toBeNull();
    const parts = new ReadableStream({
      start(controller) {
        for (let i = 0; i < 9; i += 1) controller.enqueue(new Uint8Array(1024).fill(32));
        controller.enqueue(new TextEncoder().encode("{}"));
        controller.close();
      },
    });
    expect(await readSmall(post(parts, { "content-length": "5" }))).toBeNull();
    expect(await readSmall(post("a=1", { "content-type": "text/plain" }))).toBeNull();
    expect(await readSmall(post("{"))).toBeNull();
  });

  it("refuses a field that it does not know", () => {
    expect(jobs.change.safeParse({ name: "Musu", news: true }).success).toBe(true);
    expect(jobs.change.safeParse({ name: "Musu", news: true, cv: "text" }).success).toBe(false);
    expect(jobs.me.safeParse({ cv: "text" }).success).toBe(false);
    expect(isJob("sign-in")).toBe(true);
    expect(isJob("constructor")).toBe(false);
  });
});

describe("what a person types", () => {
  it("takes an address in capitals and a code with spaces", () => {
    const read = jobs["sign-in"].parse({ email: " Musu@Example.COM ", code: "123 456" });
    expect(read).toEqual({
      email: "musu@example.com",
      code: "123456",
      news: false,
      tool: null,
      shared: false,
    });
    for (const email of ["", "musu", "a@b", "a@b.com,c@d.com", "a@b.com\nBcc: c@d.com"])
      expect(jobs.code.safeParse({ email }).success, email).toBe(false);
    for (const code of ["12345", "1234567", "abcdef", "１２３４５６"])
      expect(jobs["change-email"].safeParse({ email: "a@b.com", code }).success, code).toBe(false);
  });
});

describe("who may ask", () => {
  const from = (headers: Record<string, string>) =>
    new Request("https://tools.example/api/account/me", { method: "POST", headers });

  it("answers only Corex Tools' own pages", () => {
    const host = "tools.example";
    expect(fromOwnPage(from({ host, origin: "https://tools.example" }))).toBe(true);
    expect(fromOwnPage(from({ host, origin: "https://evil.example" }))).toBe(false);
    expect(fromOwnPage(from({ host, origin: "https://tools.example.evil" }))).toBe(false);
    expect(fromOwnPage(from({ host, origin: "null" }))).toBe(false);
    expect(fromOwnPage(from({ host }))).toBe(false);
  });

  it("counts one home as one visitor", () => {
    const visitor = (address: string) => visitorOf(from({ "x-forwarded-for": address }));
    expect(visitor("41.86.1.2, 10.0.0.1")).toBe("41.86.1.2");
    expect(visitor("2C0F:F248:0012:3400:1:2:3:4")).toBe("2c0f:f248:12:3400");
    expect(visitor("2c0f:f248:12:3400::9")).toBe("2c0f:f248:12:3400");
    expect(visitor("2c0f:f248::9")).toBe("2c0f:f248:0:0");
    expect(visitor("::1")).toBe("0:0:0:0");
    expect(visitor("::ffff:41.86.1.2")).toBe("::ffff:41.86.1.2");
    expect(visitorOf(from({}))).toBe("unknown");
  });
});

describe("codes", () => {
  it("sends 6 digits by email and gives the database only hashes", async () => {
    replies = { tools_start_code: "send" };
    expect(await startCode("musu@example.com", "41.86.1.2")).toBe("sent");
    expect(jobsOf()).toEqual(["tools_start_code", "emails"]);
    const [stored, mail] = [calls[0]?.body, calls[1]?.body];
    const code = /\d{6}/.exec(mail?.subject as string)?.[0] ?? "none";
    expect(mail?.to).toEqual(["musu@example.com"]);
    expect(Object.keys(stored ?? {}).sort()).toEqual([
      "p_address_hash",
      "p_code_hash",
      "p_visitor_hash",
    ]);
    for (const value of Object.values(stored ?? {})) expect(value).toMatch(/^[0-9a-f]{64}$/);
    // Signing in with it leads to the same hashes, so the code fits.
    replies = { tools_sign_in: { state: "name" } };
    expect(
      await signIn({ email: "musu@example.com", code, news: false, tool: null, shared: false }),
    ).toEqual({ state: "name" });
    expect(calls[2]?.body).toMatchObject({
      p_address_hash: stored?.p_address_hash,
      p_code_hash: stored?.p_code_hash,
    });
  });

  it("does the same for every address, known or not (ACC-04)", async () => {
    replies = { tools_start_code: "send" };
    await startCode("known@example.com", "v");
    const known = jobsOf();
    calls = [];
    await startCode("new@example.com", "v");
    expect(jobsOf()).toEqual(known);
  });

  it("sends nothing when a limit is reached", async () => {
    for (const state of ["wait", "often", "full"]) {
      calls = [];
      replies = { tools_start_code: state };
      expect(await startCode("musu@example.com", "v")).toBe(state);
      expect(jobsOf()).toEqual(["tools_start_code"]);
    }
  });

  it("takes the code back when the email could not be sent", async () => {
    replies = { tools_start_code: "send", emails: new Response("{}", { status: 422 }) };
    expect(await startCode("musu@example.com", "v")).toBe("mail");
    expect(jobsOf()).toEqual(["tools_start_code", "emails", "tools_forget_code"]);
  });
});

describe("without its settings", () => {
  it("has no accounts, and guesses nothing", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    await expect(startCode("musu@example.com", "v")).rejects.toThrow(AccountsOff);
    await expect(whoIs("secret")).rejects.toThrow(AccountsOff);
    expect(calls).toEqual([]);
  });

  it("says that the accounts are off when the database gives an error", async () => {
    replies = { tools_me: new Response(`{"message":"no such schema"}`, { status: 404 }) };
    await expect(whoIs("secret")).rejects.toThrow(AccountsOff);
  });

  it("never writes a code into the log of the server", async () => {
    const written = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    expect(await sendCode("a@example.com", "123456", { NODE_ENV: "production" })).toBe(false);
    expect(written).not.toHaveBeenCalled();
    expect(await sendCode("a@example.com", "123456", { NODE_ENV: "development" })).toBe(true);
    expect(written).toHaveBeenCalledOnce();
    written.mockRestore();
  });

  it("logs why an email was not sent, without the address, the code or the key", async () => {
    const written = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const refused = (status: number, body: string) =>
      vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status })));
    const env = { NODE_ENV: "production", RESEND_API_KEY: "re_secret", EMAIL_FROM: "f" };
    const message = "a@example.com 123456 re_secret";
    const tries: [Record<string, string>, typeof fetch, string][] = [
      [{ ...env, RESEND_API_KEY: "" }, fetch, "RESEND_API_KEY is empty"],
      [{ ...env, EMAIL_FROM: "" }, fetch, "EMAIL_FROM is empty"],
      [
        env,
        refused(401, JSON.stringify({ name: "invalid_api_key", message })),
        "401 invalid_api_key",
      ],
      [env, refused(403, JSON.stringify({ name: message })), "403"],
      [env, refused(500, message), "500"],
      [env, vi.fn<typeof fetch>(() => Promise.reject(new Error(message))), "Resend did not answer"],
    ];
    for (const [settings, send, why] of tries) {
      expect(await sendCode("a@example.com", "123456", settings, send)).toBe(false);
      expect(written).toHaveBeenLastCalledWith(`[accounts] email not sent: ${why}\n`);
    }
    written.mockRestore();
  });

  it("sends the mail key to Resend only", async () => {
    const env = { RESEND_API_KEY: "k", EMAIL_FROM: "f" };
    for (const [server, expected] of [
      ["https://evil.example", "https://api.resend.com/emails"],
      ["http://127.0.0.1:1@evil.example", "https://api.resend.com/emails"],
      ["http://127.0.0.1:4792", "http://127.0.0.1:4792"],
    ]) {
      const send = vi.fn<typeof fetch>(() => Promise.resolve(new Response("{}")));
      await sendCode("a@example.com", "123456", { ...env, EMAIL_TEST_SERVER: server }, send);
      expect(send.mock.calls[0]?.[0]).toBe(expected);
    }
  });
});

describe("the email", () => {
  it("has the code, how long it works, and no link or name", () => {
    const mail = codeMail("004271");
    expect(mail.subject).toBe("004271 is your Corex Tools code");
    for (const text of [mail.text, mail.html]) {
      expect(text).toContain("004271");
      expect(text).toContain("10 minutes");
      expect(text).not.toMatch(/https?:|href|<img/);
    }
  });
});
