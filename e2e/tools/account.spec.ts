import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
  widths,
} from "../helpers";
import { codeFor, database, mailsTo, newAddress } from "./accounts";
import { keptForOffline, leaks, notAllowed, warmed, watchedBrowser } from "./network";
import { openPdf } from "./pdf";
import { download, next, smallPhone } from "./qr";

const line = "Made with Corex Tools";
const title = (page: Page, name: string) =>
  expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

async function poster(page: Page) {
  await page.goto("/qr");
  await page.getByLabel("Website address").fill("https://palavacorner.example/menu");
  await next(page, "A4 poster");
  await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
}

/** From "Make a free account" or "Get it without the line" until signed in. */
async function join(page: Page, email: string, mailbox: APIRequestContext = page.request) {
  await page.getByLabel("Your name").fill("Mary Kollie");
  await page.getByLabel("Email").fill(email);
  await press(page, "Send me the code");
  await page.getByLabel("Code", { exact: true }).fill(await codeFor(mailbox, email));
  await press(page, "Continue");
}

async function account(page: Page, email: string) {
  await page.goto("/account#join");
  await join(page, email);
  await title(page, "Your account");
}

const people = (email: string) =>
  database(
    "run",
    `select name, email, news, first_tool from $S.tools_people where email = '${email}'`,
  );

// Every test is a home of its own: one visitor may ask for 20 codes an hour (ACC-03).
test.beforeEach(async ({ context }, info) => {
  await context.setExtraHTTPHeaders({ "x-forwarded-for": `home-${info.testId}-${Date.now()}` });
});

test.describe("on a phone", () => {
  test.use(smallPhone);

  test("a person joins at the download and gets the same file without the line (ACC-07)", async ({
    browser,
    request,
  }) => {
    test.slow();
    const watched = await watchedBrowser(browser, smallPhone);
    const page = await watched.context.newPage();
    const email = newAddress("mary");
    await poster(page);
    const before = await openPdf(browser, (await download(page)).file);
    expect(before[0]?.text).toContain(line);
    await page.getByRole("button", { name: "Get it in another form" }).click();

    await press(page, "Download without watermark");
    await title(page, "Get it without the line");
    await expect(page.getByText("Waits for you here. Nothing you typed is lost.")).toBeVisible();
    // Nobody is asked to say yes by a tick that is already there (ACC-01).
    await expect(page.getByLabel(/Send me tips and news/)).not.toBeChecked();
    await join(page, email, request);

    await expect(page.getByText("Welcome, Mary. The line is gone.")).toBeVisible();
    await title(page, "Your poster is ready");
    await expect(page.getByRole("button", { name: "Download without watermark" })).toBeHidden();
    await expect(page.getByRole("link", { name: "Your account, Mary" })).toBeVisible();
    const after = await openPdf(browser, (await download(page)).file);
    expect(after[0]?.text).toContain("palavacorner.example/menu");
    expect(after[0]?.text).not.toContain(line);
    expect(people(email)).toEqual([{ name: "Mary Kollie", email, news: false, first_tool: "qr" }]);

    // Name and address travel to the account address and to nowhere else; the work never (TOOL-01).
    expect(notAllowed(watched.sent, { account: true })).toEqual([]);
    expect(leaks(watched.sent, ["palavacorner"])).toEqual([]);
    const other = watched.sent.filter(({ url }) => !url.pathname.startsWith("/api/account/"));
    expect(leaks(other, [email, "Kollie"])).toEqual([]);
    await watched.close();
  });

  test("signed in, downloads have no line without internet either (ACC-07)", async ({
    page,
    browser,
  }) => {
    await account(page, newAddress("offline"));
    await poster(page);
    await warmed(page);
    await keptForOffline(page, "/qr");
    await page.context().setOffline(true);
    await page.reload();
    await expect(page.getByRole("link", { name: "Your account, Mary" })).toBeVisible();
    await expect(page.getByText("Without the Corex line.")).toBeVisible();
    const [sheet] = await openPdf(browser, (await download(page)).file);
    expect(sheet?.text).not.toContain(line);
  });

  test("closing the page while looking for the code loses nothing", async ({ page }) => {
    const email = newAddress("closed");
    await poster(page);
    await press(page, "Download without watermark");
    await page.getByLabel("Your name").fill("Mary Kollie");
    await page.getByLabel("Email").fill(email);
    await press(page, "Send me the code");
    await title(page, "Type the code from your email");
    await page.waitForTimeout(400);
    await page.reload();
    await title(page, "Type the code from your email");
    await page.getByLabel("Code", { exact: true }).fill(await codeFor(page.request, email));
    await press(page, "Continue");
    await title(page, "Your poster is ready");
    await expect(page.getByText("Without the Corex line.")).toBeVisible();
  });

  test("the screens say the same for known and new addresses (ACC-04)", async ({ browser }) => {
    const known = newAddress("known");
    const first = await browser.newContext(smallPhone);
    await account(await first.newPage(), known);
    // The minute between two codes is over.
    database(
      "run",
      "update $S.tools_codes set sent_at = sent_at - interval '2 minutes' returning 1",
    );
    const seen: string[] = [];
    for (const email of [known, newAddress("new")]) {
      const context = await browser.newContext(smallPhone);
      const page = await context.newPage();
      await page.goto("/account");
      await page.getByLabel("Email").fill(email);
      await press(page, "Send me the code");
      await title(page, "Type the code from your email");
      const words = await page.getByRole("main").innerText();
      seen.push(words.replace(email, "…").replace(/in \d+ seconds?/, "in … seconds"));
      await context.close();
    }
    expect(seen[0]).toBe(seen[1]);
    await first.close();
  });

  test("somebody new who only signs in is asked for a name after the code", async ({ page }) => {
    const email = newAddress("later");
    await page.goto("/account");
    await page.getByLabel("Email").fill(email);
    await press(page, "Send me the code");
    await page.getByLabel("Code", { exact: true }).fill(await codeFor(page.request, email));
    await press(page, "Continue");
    await title(page, "What is your name?");
    await expectNoSeriousA11yViolations(page);
    await press(page, "Make my account");
    await expect(page.getByText("Type your name.")).toBeVisible();
    await page.getByLabel("Your name").fill("Peter Flomo");
    await page.getByLabel(/Send me tips and news/).check();
    await press(page, "Make my account");
    await title(page, "Your account");
    expect(people(email)).toEqual([{ name: "Peter Flomo", email, news: true, first_tool: null }]);
  });

  test("wrong codes and missing boxes say what to do (TOOL-07)", async ({ page }) => {
    const email = newAddress("wrong");
    await page.goto("/account#join");
    await press(page, "Send me the code");
    await expect(page.getByText("Type your name.")).toBeVisible();
    await expect(page.getByLabel("Your name")).toBeFocused();
    await expect(page.getByText(/Type your whole email address/)).toBeVisible();
    await page.getByLabel("Your name").fill("Mary");
    await page.getByLabel("Email").fill(email);
    await press(page, "Send me the code");
    const right = await codeFor(page.request, email);
    const code = page.getByLabel("Code", { exact: true });
    await code.fill(right === "111111" ? "222222" : "111111");
    for (let i = 0; i < 5; i++) {
      await press(page, "Continue");
      await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
      await expect(page.getByRole("alert").filter({ hasText: "code" })).toBeVisible();
    }
    await code.fill(right);
    await press(page, "Continue");
    await expect(page.getByText("This code no longer works")).toBeVisible();
    await expect(page.getByText(/You can ask for a new code in \d+ second/)).toBeVisible();
    await press(page, "Use another email address");
    await expect(page.getByLabel("Email")).toHaveValue(email);
  });

  test("changing, signing out and deleting (ACC-05)", async ({ page, browser }) => {
    test.slow();
    const [email, other] = [newAddress("change"), newAddress("changed")];
    await account(page, email);
    await page.getByLabel("Name", { exact: true }).fill("Mary Doe");
    await page.getByLabel(/Send me tips and news/).check();
    await press(page, "Save changes");
    await expect(page.getByText("Saved.")).toBeVisible();
    await expect(page.getByText(/You said yes on \d+ \w+ \d{4}/)).toBeVisible();
    expect(people(email)).toMatchObject([{ name: "Mary Doe", news: true }]);

    // A new address counts only after its code.
    await page.getByLabel("Email").fill(other);
    await press(page, "Save changes");
    await expect(page.getByText(/You can ask for a new code in/)).toBeVisible();
    // Another change made while the code is on its way is saved as well.
    await page.getByLabel(/Send me tips and news/).uncheck();
    await page.getByLabel("Code", { exact: true }).fill(await codeFor(page.request, other));
    expect(people(other)).toEqual([]);
    await press(page, "Use the new address");
    await expect(page.getByText("Saved.")).toBeVisible();
    expect(people(email)).toEqual([]);
    expect(people(other)).toMatchObject([{ news: false }]);

    // A second phone, then deleting on the first one ends both.
    database(
      "run",
      "update $S.tools_codes set sent_at = sent_at - interval '2 minutes' returning 1",
    );
    const second = await browser.newContext(smallPhone);
    const there = await second.newPage();
    await there.goto("/account");
    await there.getByLabel("Email").fill(other);
    await press(there, "Send me the code");
    await expect.poll(async () => (await mailsTo(there.request, other)).length).toBe(2);
    await there.getByLabel("Code", { exact: true }).fill(await codeFor(there.request, other));
    await press(there, "Continue");
    await title(there, "Your account");

    await press(page, "Delete my account");
    await expectNoSeriousA11yViolations(page);
    await page.getByRole("dialog").getByRole("button", { name: "Delete my account" }).click();
    await expect(page.getByText("Your account is deleted.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
    expect(people(other)).toEqual([]);
    await there.reload();
    await expect(there.getByRole("link", { name: "Sign in" })).toBeVisible();
    await second.close();
  });

  test("a “no” from elsewhere is not turned back into a yes", async ({ page }) => {
    const email = newAddress("elsewhere");
    await account(page, email);
    await page.getByLabel(/Send me tips and news/).check();
    await press(page, "Save changes");
    await expect(page.getByText("Saved.")).toBeVisible();
    database("run", `update $S.tools_people set news = false where email = '${email}' returning 1`);
    // Without an answer from the server the phone still believes in the yes.
    await page.route("**/api/account/me", (route) => route.abort());
    await page.reload();
    await expect(page.getByLabel(/Send me tips and news/)).toBeChecked();
    await page.getByLabel("Name", { exact: true }).fill("Mary Doe");
    await press(page, "Save changes");
    await expect(page.getByText("Saved.")).toBeVisible();
    await expect(page.getByLabel(/Send me tips and news/)).not.toBeChecked();
    expect(people(email)).toMatchObject([{ name: "Mary Doe", news: false }]);
    // With an answer the box follows at once.
    database("run", `update $S.tools_people set news = true where email = '${email}' returning 1`);
    await page.unroute("**/api/account/me");
    await page.reload();
    await expect(page.getByLabel(/Send me tips and news/)).toBeChecked();
  });

  test("a code that ended on the name page can be asked for again", async ({ page }) => {
    const email = newAddress("slow");
    await page.goto("/account");
    await page.getByLabel("Email").fill(email);
    await press(page, "Send me the code");
    await page.getByLabel("Code", { exact: true }).fill(await codeFor(page.request, email));
    await press(page, "Continue");
    await title(page, "What is your name?");
    database(
      "run",
      "update $S.tools_codes set expires_at = now() - interval '1 minute' returning 1",
    );
    await page.getByLabel("Your name").fill("Peter");
    await press(page, "Make my account");
    await title(page, "Type the code from your email");
    await expect(page.getByText("This code no longer works")).toBeVisible();
    await expect(page.getByText(/You can ask for a new code in/)).toBeVisible();
  });

  test("a person who signs in from a tool can come back from the email app, also with a Wi-Fi code", async ({
    page,
  }) => {
    const email = newAddress("wifi");
    await page.goto("/qr");
    await press(page, "Wi-Fi");
    await page.getByLabel("Name of the Wi-Fi").fill("Palava Corner");
    await page.getByRole("textbox", { name: "Password" }).fill("ricefish2026");
    await next(page);
    await press(page, "Download without watermark");
    await press(page, "Already have an account? Sign in");
    await page.getByLabel("Email").fill(email);
    await press(page, "Send me the code");
    await title(page, "Type the code from your email");
    await page.waitForTimeout(400);
    await page.reload();
    await title(page, "Type the code from your email");
    await page.getByLabel("Code", { exact: true }).fill(await codeFor(page.request, email));
    await press(page, "Continue");
    await title(page, "What is your name?");
    await page.getByLabel("Your name").fill("Mary");
    await press(page, "Make my account");
    await title(page, "Make a QR code");
    await expect(page.getByRole("link", { name: "Your account, Mary" })).toBeVisible();
  });

  test("signing out works without internet too", async ({ page }) => {
    const email = newAddress("out");
    await account(page, email);
    await page.context().setOffline(true);
    await press(page, "Sign out");
    await expect(page.getByText(/^You are signed out/)).toBeVisible();
    const open = () =>
      database(
        "run",
        `select 1 from $S.tools_phones x join $S.tools_people p on p.id = x.person_id where p.email = '${email}'`,
      ).length;
    expect(open()).toBe(1);
    // The server hears about it as soon as there is internet again.
    await page.context().setOffline(false);
    await expect.poll(open).toBe(0);
    await page.reload();
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  });

  test("“Clear everything” also signs out (TOOL-04)", async ({ page }) => {
    await account(page, newAddress("clear"));
    await press(page, "Clear everything");
    await expect(page.getByRole("dialog").getByText("Your sign-in")).toBeVisible();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^(Clear|Remove|Delete)/ })
      .click();
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  });

  test("the stop link needs one tap and no sign-in; opening it does nothing (ACC-08)", async ({
    page,
  }) => {
    const email = newAddress("stop");
    await account(page, email);
    await page.getByLabel(/Send me tips and news/).check();
    await press(page, "Save changes");
    await expect(page.getByText("Saved.")).toBeVisible();
    const [row] = database("run", `select stop_code from $S.tools_people where email = '${email}'`);
    await page.context().clearCookies();
    await page.goto(`/stop#${String(row?.stop_code)}`);
    await title(page, "Stop the news from Corex?");
    await page.waitForTimeout(500);
    expect(people(email)).toMatchObject([{ news: true }]);
    await press(page, "Stop the news");
    await title(page, "You get no more news from Corex");
    expect(people(email)).toMatchObject([{ news: false }]);
  });

  test("a full day says so, and the download with the line still works (ACC-06)", async ({
    page,
    browser,
  }) => {
    await poster(page);
    // What the server answers on a full day is tested in packages/db and account-address.
    await page.route("**/api/account/code", (route) => route.fulfill({ json: { state: "full" } }));
    await press(page, "Download without watermark");
    await page.getByLabel("Your name").fill("Mary");
    await page.getByLabel("Email").fill(newAddress("full"));
    await press(page, "Send me the code");
    await expect(page.getByText("We cannot send more emails today")).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await press(page, "Download with the line instead");
    const [sheet] = await openPdf(browser, (await download(page)).file);
    expect(sheet?.text).toContain(line);
  });

  test("a failing server leaves the tool working (TOOL-07)", async ({ page }) => {
    await page.route("**/api/account/*", (route) => route.abort());
    await page.goto("/account");
    await page.getByLabel("Email").fill("mary@example.com");
    await press(page, "Send me the code");
    await expect(page.getByText("Accounts do not work right now")).toBeVisible();
    await page.context().setOffline(true);
    await press(page, "Send me the code");
    await expect(page.getByText("You have no internet")).toBeVisible();
  });
});

test("on a shared computer the sign-in ends with the browser (ACC-07)", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/account#join");
  await press(page, "It is shared. Do not save anything.");
  await join(page, newAddress("shared"));
  await expect(page.getByText(/You are signed in until the browser closes/)).toBeVisible();
  // A cookie without an end is gone when the browser closes.
  const cookies = await context.cookies();
  expect(cookies.length).toBeGreaterThan(0);
  expect(cookies.map(({ expires }) => expires)).toEqual(cookies.map(() => -1));
  await context.close();
});

test("saying later that a computer is shared ends the sign-in too", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/account#join");
  await press(page, "It is mine. Save my work here.");
  await join(page, newAddress("mine"));
  await expect(page.getByText(/You are signed in until \d/)).toBeVisible();
  expect((await context.cookies()).every(({ expires }) => expires > 0)).toBe(true);
  await press(page, "Change");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^It is shared/ })
    .click();
  await expect(page.getByText(/You are signed in until the browser closes/)).toBeVisible();
  expect((await context.cookies()).map(({ expires }) => expires)).toEqual([-1, -1]);
  await context.close();
});

test("the account screens are easy to reach at every width (TOOL-08)", async ({ page }) => {
  test.slow();
  const fits = async () => {
    for (const width of widths) {
      await setWidth(page, width);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      await expectNoSeriousA11yViolations(page);
    }
  };
  const email = newAddress("a-very-long-address-that-does-not-break-the-page");
  await poster(page);
  await press(page, "Download without watermark");
  await title(page, "Get it without the line");
  await fits();
  await page.getByLabel("Your name").fill("Wilhelmina-Josephine Kollie");
  await page.getByLabel("Email").fill(email);
  await press(page, "Send me the code");
  await title(page, "Type the code from your email");
  await fits();
  await page.getByLabel("Code", { exact: true }).fill(await codeFor(page.request, email));
  await press(page, "Continue");
  await title(page, "Your poster is ready");
  await fits();
  await page.goto("/account");
  await title(page, "Your account");
  await expect(page.getByLabel("Name", { exact: true })).toBeVisible();
  await fits();
});

test("saying it while the page is still asking who is signed in works too", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/account#join");
  await press(page, "It is mine. Save my work here.");
  await join(page, newAddress("early"));
  await expect(page.getByText(/You are signed in until \d/)).toBeVisible();
  // The browser forgot what it kept, but not the cookie.
  await page.goto("/~offline");
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise((resolve) => {
      const gone = indexedDB.deleteDatabase("corex-tools");
      gone.onsuccess = gone.onerror = resolve;
    });
  });
  let first = true;
  await page.route("**/api/account/me", async (route) => {
    if (first) await new Promise((resolve) => setTimeout(resolve, 1500));
    first = false;
    await route.continue();
  });
  await page.goto("/account");
  await press(page, "It is shared. Do not save anything.");
  await expect(page.getByText(/You are signed in until the browser closes/)).toBeVisible();
  await expect
    .poll(async () => (await context.cookies()).map(({ expires }) => expires))
    .toEqual([-1, -1]);
  await context.close();
});
