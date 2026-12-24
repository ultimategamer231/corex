// A member's own page on their phone (docs/church-plan.md, C8, CHU-11, CHU-14 to CHU-16).
import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { open, signInAs, unique } from "./helpers";

const letters = () => unique().replace(/\d/g, (d) => "abcdefghij".charAt(Number(d)));

/** A member of this test alone, with a phone number. Returns their own record's address. */
async function addMember(office: Page, first: string): Promise<{ name: string; path: string }> {
  const last = `Zz${letters()}`;
  await open(office, "/members/new");
  await office.getByLabel(/^First name/).fill(first);
  await office.getByLabel(/^Last name/).fill(last);
  await office.getByLabel(/^Phone/).fill(`077${unique()}`);
  await office
    .getByRole("button", { name: /^(Save|Add)/ })
    .last()
    .click();
  await expect(office.getByRole("heading", { level: 1, name: `${first} ${last}` })).toBeVisible();
  return { name: `${first} ${last}`, path: new URL(office.url()).pathname };
}

/** The office makes a link; what WhatsApp would send is read from the button. */
async function linkFor(office: Page): Promise<string> {
  await office.getByRole("button", { name: "Send the link" }).click();
  const dialog = office.getByRole("dialog");
  const href = await dialog.getByRole("link", { name: "Send on WhatsApp" }).getAttribute("href");
  await expect(dialog.getByRole("img", { name: /^Code that opens/ })).toBeVisible();
  await office.keyboard.press("Escape");
  const text = new URL(href ?? "").searchParams.get("text") ?? "";
  return new URL(/https?:\S+\/link\/\S+/.exec(text)?.[0] ?? "").pathname;
}

/** Somebody's own phone, without any sign-in. */
async function newPhone(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/141 Mobile",
  });
  return context.newPage();
}

async function openLink(phone: Page, path: string) {
  await open(phone, path);
  await phone.getByRole("button", { name: "Open my page on this phone" }).click();
}

test("a link opens the page once, on one phone (CHU-15)", async ({ page, browser, baseURL }) => {
  await signInAs(page, "secretary");
  await addMember(page, "Once");
  const link = await linkFor(page);
  const phone = await newPhone(browser, baseURL);
  await open(phone, "/my");
  await expect(phone.getByRole("heading", { level: 1 })).toHaveText(
    "Your page is not open on this phone",
  );
  for (const path of ["/my/giving", "/my/events", "/my/bible", "/my/phones", "/my/card"]) {
    await phone.goto(path);
    await expect(phone).toHaveURL(/\/my$/);
  }
  await openLink(phone, link);
  await expect(phone.getByRole("heading", { level: 1 })).toHaveText(/^Good \w+, Once$/);
  await expect(phone.getByText("Add to Home screen")).toBeVisible();

  const second = await newPhone(browser, baseURL);
  await openLink(second, link);
  await expect(second.getByRole("alert").first()).toContainText("already used");

  // The office sees the phone and closes it.
  await page.reload();
  await expect(page.getByText("Android phone", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Close the Android phone/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Close it" }).click();
  await expect(page.getByText("Not open on a phone yet")).toBeVisible();
  await open(phone, "/my");
  await expect(phone.getByRole("heading", { level: 1 })).toHaveText(
    "Your page is not open on this phone",
  );
  await Promise.all([phone.context().close(), second.context().close()]);
});

test("giving opens with the treasurer, and mobile money counts after the check (CHU-11, CHU-16)", async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  test.setTimeout(90_000);
  await signInAs(page, "secretary");
  const member = await addMember(page, "Giver");
  const phone = await newPhone(browser, baseURL);
  await openLink(phone, await linkFor(page));
  await phone.getByRole("link", { name: "Giving" }).click();
  await expect(phone.getByRole("heading", { name: "Closed on this phone" })).toBeVisible();
  await saveScreenshot(phone, testInfo, "church-member-giving-closed-390");
  const code = (await phone.getByText(/^\d{3} \d{3}$/).textContent()) ?? "";
  expect((await phone.request.get("/my/giving/pdf")).headers()["content-type"]).not.toContain(
    "pdf",
  );
  // The secretary has no way to open it.
  await expect(page.getByRole("button", { name: "Open giving" })).toHaveCount(0);

  const treasurer = await (await browser.newContext({ baseURL })).newPage();
  await signInAs(treasurer, "treasurer");
  await open(treasurer, member.path.replace("/members/", "/giving/members/"));
  await treasurer.getByRole("button", { name: "Open giving" }).click();
  const dialog = treasurer.getByRole("dialog");
  await dialog.getByLabel(/^The six numbers/).fill("12");
  await dialog.getByRole("button", { name: "Open giving" }).click();
  await expect(dialog.getByRole("alert").first()).toContainText("No phone of this member");
  await dialog.getByLabel(/^The six numbers/).fill(code);
  await dialog.getByRole("button", { name: "Open giving" }).click();
  await expect(treasurer.getByText("Giving open", { exact: true })).toBeVisible();

  await phone.getByRole("link", { name: "It is open now" }).click();
  await expect(phone.getByRole("heading", { level: 1 })).toHaveText(/^My giving in 20/);
  await phone.waitForLoadState("networkidle");
  await phone.getByRole("button", { name: "I sent mobile money" }).click();
  const form = phone.getByRole("dialog");
  await form.getByLabel(/^Amount/).fill("25");
  await form.getByLabel(/^Currency/).selectOption("USD");
  await form.getByLabel(/^Sent with/).selectOption("orange_money");
  await form.getByLabel(/^Number of the payment/).fill(`PP${unique()}`);
  await form.getByRole("button", { name: "Tell the treasurer" }).click();
  await expect(phone.getByText("Being checked")).toBeVisible();
  await expect(phone.getByText("US$0.00")).toBeVisible();

  await open(treasurer, "/giving/payments?show=waiting");
  const row = treasurer.getByRole("listitem").filter({ hasText: member.name });
  await expect(row).toContainText("written by the member");
  await row.getByRole("button", { name: /^Check/ }).click();
  await treasurer.getByRole("button", { name: "Yes, the money is there" }).click();
  await expect(treasurer.getByRole("dialog")).toBeHidden();
  await expect(row).toHaveCount(0);

  await phone.reload();
  await expect(phone.getByText("Being checked")).toHaveCount(0);
  await expect(phone.getByText("US$25.00")).toHaveCount(2);
  const pdf = await phone.request.get("/my/giving/pdf");
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect(pdf.headers()["cache-control"]).toContain("no-store");
  await saveScreenshot(phone, testInfo, "church-member-giving-390");
  await Promise.all([phone.context().close(), treasurer.context().close()]);
});

test("a member answers an invitation and opens the reading", async ({ page, browser, baseURL }) => {
  await signInAs(page, "secretary");
  await addMember(page, "Comes");
  const phone = await newPhone(browser, baseURL);
  await openLink(phone, await linkFor(page));
  await phone.getByRole("link", { name: "Events" }).click();
  const event = phone.getByRole("form", { name: "Will you come to Watch Night service?" });
  await event.getByRole("button", { name: "I will come" }).click();
  await expect(event.getByRole("button", { name: "I will come" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await event.getByRole("button", { name: "I cannot come" }).click();
  await expect(event.getByRole("button", { name: "I cannot come" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // An event for chosen people is not everybody's to see.
  await expect(phone.getByText("Leaders meeting")).toHaveCount(0);
  await phone.context().close();
});

test("the card and the Bible open without internet, giving does not", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  await signInAs(page, "secretary");
  await addMember(page, "Offline");
  const phone = await newPhone(browser, baseURL);
  await openLink(phone, await linkFor(page));
  await phone.waitForFunction(async () =>
    Boolean(await (await caches.open("my-pages")).match("/my/card")),
  );
  await phone.waitForFunction(() => window.localStorage.getItem("my-card-kept") !== null);
  await phone.getByRole("link", { name: "Bible" }).click();
  await phone.waitForLoadState("networkidle");
  await phone.getByRole("button", { name: "Save for offline" }).click();
  await expect(phone.getByText("Works offline")).toBeVisible({ timeout: 30_000 });
  await phone.waitForFunction(async () =>
    Boolean(await (await caches.open("my-pages")).match("/my/bible")),
  );
  await phone.context().setOffline(true);
  for (const path of ["/my", "/my/giving"]) {
    await phone.goto(path);
    await expect(phone).toHaveURL(/\/my\/card$/);
    await expect(phone.getByRole("img", { name: /^QR code of/ })).toBeVisible();
  }
  await phone.goto("/my/bible?at=John 11:35");
  await expect(phone.getByRole("button", { name: /Jesus wept/ })).toBeVisible();
  const kept = await phone.evaluate(async () => {
    const all = await Promise.all(
      (await caches.keys()).map(async (k) =>
        (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname),
      ),
    );
    return all.flat().filter((path) => path.startsWith("/my"));
  });
  expect(kept.sort()).toEqual(["/my/bible", "/my/card"]);

  // Closing the page on this phone leaves nothing behind.
  await phone.context().setOffline(false);
  await open(phone, "/my/phones");
  await phone.getByRole("button", { name: "Close this phone" }).click();
  await phone.getByRole("dialog").getByRole("button", { name: "Close it" }).click();
  await expect(phone.getByRole("heading", { level: 1 })).toHaveText(
    "Your page is not open on this phone",
  );
  await expect.poll(() => phone.evaluate(() => caches.has("my-pages"))).toBe(false);
  await phone.context().close();
});

test("every screen of the member is accessible and fits", async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  test.setTimeout(120_000);
  await signInAs(page, "secretary");
  // The fixture's Grace has a pledge, gifts and answers.
  await open(page, "/members?q=grace toe");
  await page.getByRole("link", { name: "Grace Toe" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Grace Toe" })).toBeVisible();
  const path = new URL(page.url()).pathname;
  const link = await linkFor(page);
  const phone = await newPhone(browser, baseURL);
  const check = async (name: string) => {
    for (const width of widths) {
      await setWidth(phone, width);
      await expectNoSeriousA11yViolations(phone);
      await expectNoHorizontalOverflow(phone);
      await expectTouchTargets(phone);
      if (width === 390 || width === 1440)
        await saveScreenshot(phone, testInfo, `church-member-${name}-${width}`);
    }
  };
  await open(phone, "/my");
  await check("closed");
  await open(phone, link);
  await check("link");
  await phone.getByRole("button", { name: "Open my page on this phone" }).click();
  await expect(phone.getByRole("heading", { level: 1 })).toHaveText(/Grace$/);
  await phone.goto("/my/giving");
  await check("giving-closed");
  const code = (await phone.getByText(/^\d{3} \d{3}$/).textContent()) ?? "";

  const treasurer = await (await browser.newContext({ baseURL })).newPage();
  await signInAs(treasurer, "treasurer");
  await open(treasurer, path.replace("/members/", "/giving/members/"));
  await treasurer.getByRole("button", { name: "Open giving" }).click();
  await treasurer.getByLabel(/^The six numbers/).fill(code);
  await treasurer.getByRole("dialog").getByRole("button", { name: "Open giving" }).click();
  await expect(treasurer.getByText("Giving open", { exact: true })).toBeVisible();
  for (const width of [390, 1440]) {
    await setWidth(treasurer, width);
    await expectNoSeriousA11yViolations(treasurer);
    await expectNoHorizontalOverflow(treasurer);
    await expectTouchTargets(treasurer);
    await saveScreenshot(treasurer, testInfo, `church-treasurer-phones-${width}`);
  }

  for (const place of ["", "/giving", "/events", "/bible", "/phones", "/card"]) {
    await open(phone, `/my${place}`);
    await check(place.slice(1) || "home");
  }
  await setWidth(phone, 390);
  await open(phone, "/my/giving");
  await phone.getByRole("button", { name: "I sent mobile money" }).click();
  await expect(phone.getByRole("dialog")).toBeVisible();
  await expectNoSeriousA11yViolations(phone);
  await expectTouchTargets(phone);
  await saveScreenshot(phone, testInfo, "church-member-sent-390");
  await Promise.all([phone.context().close(), treasurer.context().close()]);
});
