// What counts towards the sign-in pause (AUTH-04): only details that were really refused.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { signIn, startSetup, verifyCode } from "@/app/(auth)/actions";

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  getUser: vi.fn(),
  signOut: vi.fn(),
  mfa: { listFactors: vi.fn(), challengeAndVerify: vi.fn() },
}));
const db = vi.hoisted(() => ({
  admin: vi.fn(),
  getUserById: vi.fn(),
  rpc: vi.fn(),
  findLink: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));
vi.mock("@/lib/request-context", () => ({
  requestContext: () => Promise.resolve({ ip: "10.0.0.1", userAgent: null }),
}));
vi.mock("@/lib/auth/links", () => ({ findLink: db.findLink }));
vi.mock("@/lib/supabase", () => ({
  getSupabase: () => Promise.resolve({ auth }),
  getServiceSupabase: () => ({
    rpc: db.rpc,
    auth: { admin: { getUserById: db.getUserById } },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: db.admin }) }) }),
  }),
}));

const REFUSED = { status: 400, code: "invalid_credentials" };
const OUTAGES = [
  { status: 0 },
  { status: 429 },
  { status: 500 },
  { status: 504 },
  { name: "AuthUnknownError" },
];
const none = { session: null };

/** Keys counted as a failure in this test. */
const counted = () =>
  db.rpc.mock.calls
    .filter(([name]) => name === "hit_rate_limit")
    .map(([, args]) => (args as { p_key: string }).p_key);
const logged = () =>
  db.rpc.mock.calls
    .filter(([name]) => name === "log_event")
    .map(([, args]) => (args as { p_action: string }).p_action);

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
const tryName = (identifier: string) =>
  signIn({ status: "idle" }, form({ identifier, password: "Some-password-1" }));

beforeEach(() => {
  vi.resetAllMocks();
  db.rpc.mockImplementation((name: string) =>
    Promise.resolve({ data: name === "rate_limit_hits" ? 0 : null, error: null }),
  );
  db.admin.mockResolvedValue({
    data: { id: "a1", user_id: "u1", username: "fatu", name: "Fatu", status: "active" },
    error: null,
  });
  db.getUserById.mockResolvedValue({ data: { user: { email: "fatu@corex.test" } }, error: null });
  auth.signInWithPassword.mockResolvedValue({ data: none, error: REFUSED });
  auth.getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
  auth.mfa.listFactors.mockResolvedValue({
    data: { totp: [{ id: "f1", status: "verified" }], all: [] },
    error: null,
  });
});

describe("AUTH-04: the password step", () => {
  it("counts a wrong password for the name and the address", async () => {
    expect((await tryName("fatu")).message).toContain("is not correct");
    expect(counted()).toEqual(["admin_signin:id:fatu", "admin_signin:ip:10.0.0.1"]);
    expect(logged()).toEqual(["sign_in_failed"]);
  });

  it.each(OUTAGES)("does not count a service that did not answer (%o)", async (error) => {
    auth.signInWithPassword.mockResolvedValue({ data: none, error });
    expect((await tryName("fatu")).message).toContain("not answering");
    expect(counted()).toEqual([]);
    expect(logged()).toEqual(["sign_in_no_answer"]);
  });

  it("does not count an account that could not be looked up", async () => {
    db.getUserById.mockResolvedValue({ data: { user: null }, error: { status: 503 } });
    expect((await tryName("fatu")).message).toContain("not answering");
    db.admin.mockResolvedValue({ data: null, error: { message: "timeout" } });
    expect((await tryName("fatu")).message).toContain("not answering");
    expect(counted()).toEqual([]);
  });

  it("never opens a session when the account could not be looked up", async () => {
    db.getUserById.mockResolvedValue({ data: { user: null }, error: { status: 503 } });
    auth.signInWithPassword.mockResolvedValue({ data: { session: {} }, error: null });
    expect((await tryName("fatu")).status).toBe("error");
    expect(auth.signOut).toHaveBeenCalledOnce();
  });

  it("answers the same for a name that does not exist, up or down", async () => {
    for (const error of [REFUSED, ...OUTAGES]) {
      auth.signInWithPassword.mockResolvedValue({ data: none, error });
      const known = await tryName("fatu");
      db.admin.mockResolvedValueOnce({ data: null, error: null });
      expect(await tryName("nobody.here")).toEqual(known);
      expect(auth.signInWithPassword).toHaveBeenLastCalledWith({
        email: "nobody@unknown.invalid",
        password: "Some-password-1",
      });
    }
  });

  it("refuses a removed admin, and counts it", async () => {
    db.admin.mockResolvedValue({ data: { user_id: "u1", status: "removed" }, error: null });
    auth.signInWithPassword.mockResolvedValue({ data: { session: {} }, error: null });
    expect((await tryName("fatu")).message).toContain("is not correct");
    expect(counted()).toHaveLength(2);
  });

  it("still pauses after five failures, before the service is asked", async () => {
    db.rpc.mockResolvedValue({ data: 5, error: null });
    expect((await tryName("fatu")).message).toContain("paused for 15 minutes");
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });
});

describe("AUTH-04: the authenticator code", () => {
  const enter = () => verifyCode({ status: "idle" }, form({ code: "123456" }));

  it("counts a wrong code", async () => {
    auth.mfa.challengeAndVerify.mockResolvedValue({ data: null, error: { status: 422 } });
    expect((await enter()).message).toContain("not correct");
    expect(counted()).toEqual(["admin_code:user:u1"]);
  });

  it.each(OUTAGES)("does not count a service that did not answer (%o)", async (error) => {
    auth.mfa.challengeAndVerify.mockResolvedValue({ data: null, error });
    expect((await enter()).message).toContain("not answering");
    auth.mfa.listFactors.mockResolvedValue({ data: null, error });
    expect((await enter()).message).toContain("not answering");
    auth.getUser.mockResolvedValue({ data: { user: null }, error });
    expect((await enter()).message).toContain("not answering");
    expect(counted()).toEqual([]);
  });
});

describe("AUTH-04: confirming the password from an authenticator reset link", () => {
  const confirm = () =>
    startSetup({ status: "idle" }, form({ token: "t".repeat(43), password: "Some-password-1" }));

  it("counts only a password that was refused", async () => {
    db.findLink.mockResolvedValue({
      id: "l1",
      kind: "authenticator_setup",
      admin: { id: "a1", user_id: "u1", username: "fatu" },
    });
    auth.signInWithPassword.mockResolvedValue({ data: none, error: { status: 504 } });
    expect((await confirm()).message).toContain("not answering");
    expect(counted()).toEqual([]);
    auth.signInWithPassword.mockResolvedValue({ data: none, error: REFUSED });
    expect(await confirm()).toMatchObject({
      fieldErrors: { password: "This password is not correct" },
    });
    expect(counted()).toHaveLength(2);
  });
});
