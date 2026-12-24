import { DEMOS, type DemoInstance } from "@corex/core/demo";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSignIn } from "./sign-in";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "10.0.0.1, 10.9.9.9" }),
}));
vi.mock("next/server", () => ({ after: vi.fn(), NextResponse: {} }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

const signInWithPassword = vi.fn();
const signOut = vi.fn();
const updateUser = vi.fn();
const hit = vi.fn();
const member = vi.fn();

function setUp(demo: DemoInstance | null, openGuest?: () => Promise<string>) {
  return createSignIn({
    place: "school",
    devPort: 3001,
    getSupabase: async () => ({ auth: { signInWithPassword, signOut, updateUser }, rpc: member }),
    getAdminSupabase: () => ({ rpc: hit }),
    demoInstance: () => demo,
    openGuest,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  signInWithPassword.mockResolvedValue({ error: null });
  member.mockResolvedValue({ error: null });
  hit.mockResolvedValue({ data: true, error: null });
});

describe("trying a demo", () => {
  it("signs in as a published role by its name alone", async () => {
    await expect(setUp(DEMOS.highschool).enterDemo("registrar")).rejects.toThrow("redirect /");
    expect(signInWithPassword.mock.calls[0]?.[0]).toMatchObject({
      email: "registrar@school.demo.corex.test",
    });
  });

  it("refuses anything that is not a published role", async () => {
    const auth = setUp(DEMOS.highschool);
    for (const slug of ["nobody", "", null, { slug: "admin" }, "admin@school.demo.corex.test"]) {
      expect(await auth.enterDemo(slug)).toMatchObject({ status: "error" });
    }
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("opens the guest's page without a sign-in, where the product has guests", async () => {
    const openGuest = vi.fn(() => Promise.resolve("/me"));
    await expect(setUp(DEMOS.loyalty, openGuest).enterDemo("guest")).rejects.toThrow(
      "redirect /me",
    );
    expect(await setUp(DEMOS.loyalty).enterDemo("guest")).toMatchObject({ status: "error" });
    expect(await setUp(null, openGuest).enterDemo("guest")).toMatchObject({ status: "error" });
    expect(openGuest).toHaveBeenCalledTimes(1);
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("does nothing for a real client", async () => {
    expect(await setUp(null).enterDemo("admin")).toMatchObject({ status: "error" });
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("counts role changes against the visitor's address, 40 per 15 minutes", async () => {
    hit.mockResolvedValue({ data: false, error: null });
    expect(await setUp(DEMOS.clinic).enterDemo("nurse")).toMatchObject({
      status: "error",
      message: expect.stringContaining("Too many") as string,
    });
    expect(hit).toHaveBeenCalledWith("demo_rate_hit", {
      p_key: "login:10.0.0.1",
      p_limit: 40,
      p_window_seconds: 900,
    });
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it("only follows paths inside the app", async () => {
    const auth = setUp(DEMOS.finance);
    await expect(auth.enterDemo("owner", "/invoices")).rejects.toThrow("redirect /invoices");
    await expect(auth.enterDemo("owner", "https://example.org")).rejects.toThrow(/redirect \/$/);
  });
});

describe("signing out", () => {
  it("ends only this visitor's session in a demo", async () => {
    await expect(setUp(DEMOS.college).signOut()).rejects.toThrow("redirect /login");
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("ends every session of a real client's user", async () => {
    await expect(setUp(null).signOut()).rejects.toThrow("redirect /login");
    expect(signOut).toHaveBeenCalledWith({ scope: "global" });
  });
});

describe("what a person is told when signing in fails", () => {
  const signIn = () => {
    const form = new FormData();
    form.set("email", "ada@example.org");
    form.set("password", "Correct1");
    return setUp(null).signIn(form);
  };

  it("says the details are wrong only when they are", async () => {
    signInWithPassword.mockResolvedValue({ error: { status: 400, code: "invalid_credentials" } });
    expect((await signIn()).message).toBe("The email or password is not correct.");
  });

  it.each([undefined, 0, 429, 500, 504])(
    "does not blame the password (status %s)",
    async (status) => {
      signInWithPassword.mockResolvedValue({ error: { status } });
      expect((await signIn()).message).toContain("not answering");
    },
  );

  it("refuses and signs out a login without access, and one that could not be checked", async () => {
    member.mockResolvedValue({ error: { code: "42501" } });
    expect((await signIn()).message).toContain("does not have access to this school");
    member.mockResolvedValue({ error: { code: "57014" } });
    expect((await signIn()).message).toContain("not answering");
    expect(signOut).toHaveBeenCalledTimes(2);
  });

  it("tells an expired reset link from an unchanged password", async () => {
    const form = new FormData();
    form.set("password", "Correct1");
    form.set("confirm", "Correct1");
    updateUser.mockResolvedValue({ error: { status: 422, code: "same_password" } });
    expect(await setUp(null).updatePassword(form)).toMatchObject({
      fieldErrors: { password: "This is your current password" },
    });
    updateUser.mockResolvedValue({ error: { status: 400, name: "AuthSessionMissingError" } });
    expect((await setUp(null).updatePassword(form)).message).toContain("expired");
    updateUser.mockResolvedValue({ error: { status: 503 } });
    expect((await setUp(null).updatePassword(form)).message).toContain("not answering");
  });
});
