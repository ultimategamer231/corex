// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { AccountsOff } from "@/lib/server/accounts";
import { POST } from "./route";

const jar = vi.hoisted(() => new Map<string, string>());
const accounts = vi.hoisted(() => ({ signIn: vi.fn(), signOut: vi.fn(), deletePerson: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: () => ({
    has: (name: string) => jar.has(name),
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => (value ? jar.set(name, value) : jar.delete(name)),
  }),
}));
vi.mock("@/lib/server/accounts", async (original) => ({
  ...(await original<object>()),
  ...accounts,
}));

const COOKIE = "corex-tools";
async function ask(job: string, body: object = {}) {
  const answer = await POST(
    new Request(`http://localhost:3020/api/account/${job}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: {
        host: "localhost:3020",
        origin: "http://localhost:3020",
        "content-type": "application/json",
      },
    }),
    { params: Promise.resolve({ job }) },
  );
  return { status: answer.status, body: (await answer.json()) as unknown };
}

beforeEach(() => {
  jar.clear();
  jar.set(COOKIE, "old-secret");
  vi.spyOn(process.stderr, "write").mockReturnValue(true);
  for (const mock of Object.values(accounts)) mock.mockReset();
});

it("signs this browser out also when the database does not answer", async () => {
  accounts.signOut.mockRejectedValue(new AccountsOff("timeout"));
  expect(await ask("sign-out")).toEqual({ status: 503, body: { state: "off" } });
  expect(jar.has(COOKIE)).toBe(false);
});

it("keeps a sign-in that worked, whatever happens to the older one", async () => {
  accounts.signIn.mockResolvedValue({ state: "in", person: { name: "Musu" }, secret: "new" });
  accounts.signOut.mockRejectedValue(new AccountsOff("timeout"));
  const answer = await ask("sign-in", { email: "musu@example.com", code: "123456" });
  expect(answer).toEqual({ status: 200, body: { state: "in", person: { name: "Musu" } } });
  expect(accounts.signOut).toHaveBeenCalledWith("old-secret");
  expect(jar.get(COOKIE)).toBe("new");
});

it("never says deleted when nothing was deleted", async () => {
  accounts.deletePerson.mockRejectedValue(new AccountsOff("timeout"));
  expect((await ask("delete")).body).toEqual({ state: "off" });
  expect(jar.has(COOKIE)).toBe(true);
  accounts.deletePerson.mockResolvedValue(false);
  expect((await ask("delete")).body).toEqual({ state: "out" });
  accounts.deletePerson.mockResolvedValue(true);
  jar.set(COOKIE, "old-secret");
  expect((await ask("delete")).body).toEqual({ state: "deleted" });
  expect(jar.has(COOKIE)).toBe(false);
});
