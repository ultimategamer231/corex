import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Access,
  modeOf,
  noticeFor,
  shouldAsk,
  type SubscriptionAnswer,
  systemUrl,
} from "./subscription";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
const connection = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("next/server", () => ({ connection }));

const answer = (over: Partial<SubscriptionAnswer> = {}): SubscriptionAnswer => ({
  today: "2027-03-20",
  open_until: "2027-03-19",
  view_until: "2027-04-18",
  unpaid: true,
  stopping: false,
  ...over,
});

describe("what a system may do", () => {
  it("is open to the last day, then only to look at for 30 days, then closed", () => {
    expect(modeOf(answer(), "2027-03-19")).toBe("open");
    expect(modeOf(answer(), "2027-03-20")).toBe("view");
    expect(modeOf(answer(), "2027-04-18")).toBe("view");
    expect(modeOf(answer(), "2027-04-19")).toBe("closed");
  });

  it("never closes without an answer, without a date, or on an answer from before the last day", () => {
    expect(modeOf(null, "2030-01-01")).toBe("open");
    expect(modeOf(answer({ open_until: null, view_until: null }), "2030-01-01")).toBe("open");
    expect(modeOf(answer({ today: "2027-03-19" }), "2027-06-01")).toBe("open");
  });

  it("asks every half hour, and every minute once the last day is over or nothing answered", () => {
    const minute = 60_000;
    expect(shouldAsk(answer(), 29 * minute, "2027-03-10")).toBe(false);
    expect(shouldAsk(answer(), 30 * minute, "2027-03-10")).toBe(true);
    expect(shouldAsk(answer(), minute, "2027-03-20")).toBe(true);
    expect(shouldAsk(answer(), minute - 1, "2027-03-20")).toBe(false);
    expect(shouldAsk(null, minute - 1, "2027-03-20")).toBe(false);
    expect(shouldAsk(null, minute, "2027-03-20")).toBe(true);
  });

  it("asks only the address of its own number, over https", () => {
    const id = "5f0c7c1e-6d0b-4d53-9a55-0d6f0b3f1c11";
    expect(systemUrl({ COREX_SYSTEM_ID: ` ${id} ` })?.href).toBe(
      `https://admin.corexlr.com/api/system/${id}`,
    );
    expect(systemUrl({})).toBeNull();
    expect(systemUrl({ COREX_SYSTEM_ID: "../login" })).toBeNull();
    expect(systemUrl({ COREX_SYSTEM_ID: id, COREX_ADMIN_URL: "http://admin.test" })).toBeNull();
    expect(systemUrl({ COREX_SYSTEM_ID: id, COREX_ADMIN_URL: "nonsense" })).toBeNull();
  });
});

describe("asking Corex Admin", () => {
  const id = "5f0c7c1e-6d0b-4d53-9a55-0d6f0b3f1c11";
  const fetched = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ now: new Date("2027-03-20T10:00:00Z") });
    vi.stubGlobal("fetch", fetched);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    vi.stubEnv("NEXT_PUBLIC_DB_SCHEMA", "client_one");
    vi.stubEnv("NEXT_PUBLIC_STORAGE_BUCKET", "client_one");
    vi.stubEnv("COREX_SYSTEM_ID", id);
  });
  afterEach(() => {
    fetched.mockReset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  const load = async () => (await import("./subscription")).getAccess;
  const reply = (body: unknown, status = 200) =>
    fetched.mockImplementation(() => Promise.resolve(Response.json(body, { status })));

  it("is decided at the visit, never while the system is built", async () => {
    connection.mockClear();
    vi.stubEnv("COREX_SYSTEM_ID", "");
    expect((await (await load())()).mode).toBe("open");
    expect(connection).toHaveBeenCalledTimes(1);
  });

  it("asks once for many pages, and opens within a minute after the payment", async () => {
    const getAccess = await load();
    reply(answer());
    const all = await Promise.all([getAccess(), getAccess(), getAccess()]);
    expect(all.map((a) => a.mode)).toEqual(["view", "view", "view"]);
    expect(fetched).toHaveBeenCalledTimes(1);
    reply(answer({ open_until: "2027-04-19", view_until: "2027-05-19", unpaid: false }));
    vi.advanceTimersByTime(59_000);
    expect((await getAccess()).mode).toBe("view");
    vi.advanceTimersByTime(1_000);
    expect((await getAccess()).mode).toBe("open");
  });

  it.each([
    ["an error", () => reply({ ok: false }, 503)],
    ["an unknown number", () => reply({ ok: false }, 404)],
    ["something else", () => reply({ open_until: "yes" })],
    ["no connection", () => fetched.mockRejectedValue(new Error("offline"))],
  ])("stays open with %s", async (_name, prepare) => {
    const getAccess = await load();
    prepare();
    expect((await getAccess()).mode).toBe("open");
    expect((await getAccess()).mode).toBe("open");
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("stays as it was when a later question gets no answer", async () => {
    const getAccess = await load();
    reply(answer());
    await getAccess();
    fetched.mockRejectedValue(new Error("offline"));
    vi.advanceTimersByTime(3_600_000);
    expect((await getAccess()).mode).toBe("view");
  });

  it("asks nothing in a demo or without a number", async () => {
    vi.stubEnv("COREX_SYSTEM_ID", "");
    expect((await (await load())()).mode).toBe("open");
    vi.stubEnv("COREX_SYSTEM_ID", id);
    vi.stubEnv("DEMO_MODE", "true");
    expect((await (await load())()).mode).toBe("open");
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe("the line at the top", () => {
  const open = (over: Partial<SubscriptionAnswer> = {}): Access => ({
    mode: "open",
    answer: answer({ today: "2027-03-01", open_until: "2027-03-31", ...over }),
  });
  const on = (access: Access, today: string, isAdmin = true) =>
    noticeFor(access, { isAdmin, orgName: "Kakata Clinic", today })?.text ?? null;

  it("is for the Admin from 30 days before, and for all staff in the last three days", () => {
    expect(on(open(), "2027-02-28")).toBeNull();
    expect(on(open(), "2027-03-01")).toContain("ends in 30 days, on 31 Mar 2027");
    expect(on(open(), "2027-03-28", false)).toBeNull();
    expect(on(open(), "2027-03-29", false)).toContain("ends in 2 days");
    expect(on(open(), "2027-03-30", false)).toContain("ends tomorrow");
    expect(on(open(), "2027-03-31", false)).toContain("ends today");
  });

  it("says nothing to a client who has paid", () => {
    expect(on(open({ unpaid: false }), "2027-03-30")).toBeNull();
  });

  it("tells a client who gave notice when the last day is", () => {
    expect(on(open({ unpaid: false, stopping: true }), "2027-03-30")).toContain(
      "This system stops tomorrow",
    );
  });

  it("tells everyone when only looking is possible, and links to Corex", () => {
    const view: Access = { mode: "view", answer: answer() };
    const notice = noticeFor(view, {
      isAdmin: false,
      orgName: "Kakata Clinic",
      today: "2027-03-20",
    });
    expect(notice?.text).toBe(
      "Your subscription ended on 19 Mar 2027. You can look, print and export until 18 Apr 2027. Nothing new can be saved.",
    );
    expect(notice?.contact).toContain("https://wa.me/231770021026?text=Hello%20Corex");
  });
});
