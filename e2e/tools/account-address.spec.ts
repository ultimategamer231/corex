// The address behind the account pages, through the real server and database
// (docs/tools-plan.md, ACC-01 to ACC-08).
import { test as base, expect } from "@playwright/test";
import { codeFor, database, mailsTo, newAddress } from "./accounts";

type Answer = { status: number; body: Record<string, unknown>; cookie: string };
type Phone = {
  ask: (job: string, data?: object, headers?: Record<string, string>) => Promise<Answer>;
  /** Asks for a code, reads the email and signs in. */
  join: (email: string, more?: object) => Promise<Answer>;
};

/** A phone with its own internet address, so that tests do not share a limit. */
const test = base.extend<{ phone: Phone }>({
  phone: async ({ request, baseURL }, give, info) => {
    const visitor = `visitor-${info.testId}-${Date.now()}`;
    const phone: Phone = {
      ask: async (job, data = {}, headers = {}) => {
        const answer = await request.post(`/api/account/${job}`, {
          data,
          headers: { origin: baseURL ?? "", "x-forwarded-for": visitor, ...headers },
        });
        return {
          status: answer.status(),
          body: (await answer.json()) as Record<string, unknown>,
          cookie: answer.headers()["set-cookie"] ?? "",
        };
      },
      join: async (email, more = {}) => {
        expect((await phone.ask("code", { email })).body).toEqual({ state: "sent" });
        const code = await codeFor(request, email);
        return phone.ask("sign-in", { email, code, name: "Musu Kollie", ...more });
      },
    };
    await give(phone);
  },
});

test("a person joins, looks, changes and deletes everything (ACC-05)", async ({ phone }) => {
  const email = newAddress();
  expect((await phone.ask("me")).body).toEqual({ state: "out" });
  const joined = await phone.join(email, { tool: "qr" });
  expect(joined.body).toMatchObject({
    state: "in",
    person: { email, name: "Musu Kollie", news: false, firstTool: "qr", shared: false },
  });
  expect(joined.cookie).toMatch(/^__Host-corex-tools=[\w-]{43};/);
  for (const part of ["httponly", "secure", "samesite=lax", "max-age=7776000", "path=/"])
    expect(joined.cookie.toLowerCase()).toContain(part);
  expect((await phone.ask("me")).body).toMatchObject({ state: "in", person: { email } });
  expect((await phone.ask("change", { name: "Musu K.", news: true })).body).toMatchObject({
    person: { name: "Musu K.", news: true },
  });
  expect((await phone.ask("delete")).body).toEqual({ state: "deleted" });
  expect((await phone.ask("me")).body).toEqual({ state: "out" });
  expect(database("run", `select 1 from $S.tools_people where email = '${email}'`)).toEqual([]);
});

test("on a shared computer the cookie ends with the browser", async ({ phone }) => {
  const joined = await phone.join(newAddress(), { shared: true });
  expect(joined.body).toMatchObject({ person: { shared: true } });
  expect(joined.cookie).toContain("__Host-corex-tools=");
  expect(joined.cookie.toLowerCase()).not.toMatch(/max-age|expires/);
  // Looking at the account does not make it stay longer.
  expect((await phone.ask("me")).cookie).toBe("");
});

test("known and new addresses get the same answers (ACC-04)", async ({ phone, request }) => {
  const [known, fresh] = [newAddress("known"), newAddress("fresh")];
  await phone.join(known);
  const ask = async (email: string) => {
    const answer = await phone.ask("code", { email });
    return { status: answer.status, body: answer.body, cookie: answer.cookie };
  };
  expect(await ask(known)).toEqual(await ask(fresh));
  const shape = async (email: string) =>
    (await mailsTo(request, email)).at(-1)?.text.replace(/\d{6}/, "code");
  expect(await shape(known)).toBe(await shape(fresh));
  const wrong = (email: string) => phone.ask("sign-in", { email, code: "000000" });
  expect((await wrong(known)).body).toEqual((await wrong(fresh)).body);
  // Only the holder of the code learns that the address is new.
  const code = await codeFor(request, fresh);
  expect((await phone.ask("sign-in", { email: fresh, code })).body).toEqual({ state: "name" });
});

test("a code stops after 5 wrong tries, and the limits are said (ACC-03)", async ({
  phone,
  request,
}) => {
  const email = newAddress();
  await phone.ask("code", { email: email.toUpperCase() });
  expect((await phone.ask("code", { email })).body).toEqual({ state: "wait" });
  const code = await codeFor(request, email);
  const other = code === "111111" ? "222222" : "111111";
  const states: unknown[] = [];
  for (let i = 0; i < 5; i += 1)
    states.push((await phone.ask("sign-in", { email, code: other, name: "X" })).body.state);
  expect(states).toEqual(["wrong", "wrong", "wrong", "wrong", "over"]);
  expect((await phone.ask("sign-in", { email, code, name: "X" })).body).toEqual({ state: "over" });
});

test("a person may ask again at once when the email could not be sent", async ({ phone }) => {
  const email = newAddress("bounce");
  expect((await phone.ask("code", { email })).body).toEqual({ state: "mail" });
  expect((await phone.ask("code", { email })).body).toEqual({ state: "mail" });
});

test("the stop link needs no sign-in (ACC-08)", async ({ phone }) => {
  const email = newAddress("news");
  await phone.join(email, { news: true });
  const [row] = database(
    "run",
    `select stop_code as stop from $S.tools_people where email = '${email}'`,
  );
  await phone.ask("sign-out");
  expect((await phone.ask("stop", row)).body).toEqual({ state: "stopped" });
  const [after] = database("run", `select news from $S.tools_people where email = '${email}'`);
  expect(after).toEqual({ news: false });
});

test("nothing else gets in (TOOL-01)", async ({ phone, request, baseURL }) => {
  const elsewhere = await phone.ask("me", {}, { origin: "https://example.com" });
  expect(elsewhere.status).toBe(403);
  expect((await phone.ask("me", { cv: "text of a document" })).status).toBe(400);
  expect((await phone.ask("change", { name: "x".repeat(5000), news: true })).status).toBe(400);
  expect((await phone.ask("upload")).status).toBe(404);
  expect((await request.get("/api/account/me")).status()).toBe(405);
  for (const page of ["/", "/qr"]) {
    const answer = await request.post(page, {
      headers: { origin: baseURL ?? "", "next-action": "0".repeat(42) },
      multipart: { file: "text of a document" },
    });
    expect(answer.status(), page).toBeGreaterThanOrEqual(400);
  }
});
