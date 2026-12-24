// Business Hub in Corex Admin (SPEC-ADMIN.md 8.3): add, publish, sell, correct, refund,
// hide and delete, checked each time through what the website's server gets. One tool goes
// through all of it, so the tests run in order.
import { crc32, deflateSync } from "node:zlib";
import { expect, type Page, test } from "@playwright/test";
import { HUB_XLSX } from "../../packages/core/src/hub";
import { buildXlsx, zip } from "../../packages/core/src/xlsx";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  saveScreenshot,
  setWidth,
  widths,
} from "../helpers";
import { localSupabase, open, OWNER_STATE, SCHEMA } from "./helpers";

test.use({ storageState: OWNER_STATE });
test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

const TITLE = "Browser test cashbook";
const SLUG = "browser-test-cashbook";

/** What the website may ask, with the website's own key. */
function website() {
  const { url, serviceKey } = localSupabase();
  const post = async (path: string, body: unknown): Promise<unknown> => {
    const answer = await fetch(`${url}${path}`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
        "Content-Profile": SCHEMA,
      },
      body: JSON.stringify(body),
    });
    if (!answer.ok) throw new Error(await answer.text());
    return answer.json();
  };
  const call = (name: string, args: Record<string, unknown> = {}) =>
    post(`/rest/v1/rpc/${name}`, args);
  return {
    url,
    async stored(prefix: string) {
      const files = await post(`/storage/v1/object/list/${SCHEMA}_hub`, { prefix, limit: 100 });
      return (files as { name: string }[]).map((file) => file.name);
    },
    async published(): Promise<string[]> {
      return ((await call("hub_published")) as { slug: string }[]).map((tool) => tool.slug);
    },
    async free(slug: string) {
      return (await call("hub_free_download", { p_slug: slug })) as { storage_path: string }[];
    },
    async link(token: string) {
      return (await call("hub_link", { p_token_hash: await hash(token) })) as {
        state: string;
        left: number;
      } | null;
    },
    async download(token: string) {
      return (await call("hub_link_download", { p_token_hash: await hash(token) })) as {
        storage_path: string;
      }[];
    },
  };
}

async function hash(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Buffer.from(digest).toString("hex");
}

/** A tiny workbook made here: no real one is in the repository. */
const workbook = (word: string) => ({
  name: "cashbook.xlsx",
  mimeType: HUB_XLSX,
  buffer: buildXlsx({ name: "Cash", columns: ["Note"], rows: [[word]] }),
});

/** A plain gray PNG. */
function picture() {
  const [width, height] = [800, 500];
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8); // 8 bits, gray
  const rows = Buffer.alloc((width + 1) * height, 0xdd);
  for (let y = 0; y < height; y++) rows[y * (width + 1)] = 0;
  return {
    name: "sheet.png",
    mimeType: "image/png",
    buffer: Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(rows)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  };
}

async function openTool(page: Page) {
  await open(page, "/hub");
  await page
    .getByRole("link", { name: `Edit ${TITLE}` })
    .filter({ visible: true })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
  await page.waitForLoadState("networkidle");
}

/** Presses a button that asks first, then its answer. */
async function confirm(page: Page, trigger: string, answer: string, reason?: string) {
  await page.getByRole("button", { name: trigger }).filter({ visible: true }).click();
  const dialog = page.getByRole("dialog");
  if (reason) await dialog.getByLabel("Reason").fill(reason);
  await dialog.getByRole("button", { name: answer }).click();
}

async function check(page: Page) {
  await expectNoSeriousA11yViolations(page);
  await expectNoHorizontalOverflow(page);
  await expectTouchTargets(page);
}

/** The link in the message that is shown once. */
async function shownLink(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Send the link" });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  const message = await dialog.getByText(/Hello Musu,/).innerText();
  const token = /\/hub\/order\/([A-Za-z0-9_-]{43})/.exec(message)?.[1];
  if (!token) throw new Error("The message has no link");
  return { dialog, message, token };
}

let sold = "";
let orderNumber = "";

test("a new tool is a draft, and publishing says what is missing", async ({ page }) => {
  await open(page, "/hub");
  await page.getByRole("button", { name: "Add a tool" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a tool" });
  // An address of the website itself cannot be taken.
  await dialog.getByLabel("Title").fill("Loan calculator");
  await dialog.getByRole("button", { name: "Add as a draft" }).click();
  await expect(dialog.getByText("The website already has a page with this name")).toBeVisible();
  await dialog.getByLabel("Title").fill(TITLE);
  await dialog.getByRole("button", { name: "Add as a draft" }).click();
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible({
    timeout: 15_000,
  });
  await page.waitForLoadState("networkidle");

  await confirm(page, `Publish ${TITLE}`, "Publish it");
  await expect(
    page.getByRole("dialog").getByText(/one line.*description.*file.*picture/i),
  ).toBeVisible();
  expect(await website().published()).not.toContain(SLUG);
});

test("a file is opened and checked before it is accepted", async ({ page }) => {
  await openTool(page);
  const form = page.getByRole("form", { name: "Upload the file" });
  const send = async (file: { name: string; mimeType: string; buffer: Buffer }) => {
    await form.getByLabel("Upload the file").setInputFiles(file);
    await form.getByRole("button", { name: "Upload", exact: true }).click();
  };
  // Named and announced as a plain workbook, but with macros inside.
  await send({
    name: "cashbook.xlsx",
    mimeType: HUB_XLSX,
    buffer: zip([
      ["[Content_Types].xml", "<Types/>"],
      ["xl/workbook.xml", "<workbook/>"],
      ["xl/vbaProject.bin", "x"],
    ]),
  });
  await expect(form.getByText(/macros/).first()).toBeVisible({ timeout: 20_000 });
  await send({ name: "cashbook.xlsx", mimeType: HUB_XLSX, buffer: Buffer.from("not a workbook") });
  await expect(form.getByRole("status")).toContainText(/not|cannot/i, { timeout: 20_000 });
  await expect(page.getByRole("list", { name: "Versions" })).toHaveCount(0);

  await send(workbook("first"));
  await expect(page.getByRole("list", { name: "Versions" })).toContainText("Version 1", {
    timeout: 20_000,
  });
});

test("the texts, the price and a picture make it ready, and publishing puts it on the website", async ({
  page,
}) => {
  await openTool(page);
  const texts = page.getByRole("form", { name: "Texts and price" });
  await texts.getByLabel("One line").fill("Dollars and Liberian dollars, side by side.");
  await texts.getByLabel("Description").fill("A test of the whole way from Admin to the website.");
  await texts.getByLabel("What is inside").fill("A sheet for cash\nA report");
  await texts.getByLabel("Price (USD)").fill("9.999");
  await texts.getByRole("button", { name: "Save" }).click();
  await expect(texts.getByText(/Enter a price between/)).toBeVisible();
  await texts.getByLabel("Price (USD)").fill("9");
  await texts.getByRole("button", { name: "Save" }).click();
  await expect(texts.getByText("Saved.")).toBeVisible();

  const form = page.getByRole("form", { name: "Add a picture" });
  await form.getByLabel("Add a picture").setInputFiles(picture());
  await form.getByLabel("Name of the sheet or page").fill("Cash");
  await form.getByLabel("What it shows").fill("The cash sheet with invented amounts");
  await form.getByRole("button", { name: "Add", exact: true }).click();
  await expect(form.getByText("Picture added.")).toBeVisible({ timeout: 20_000 });

  // The picture itself shows, not only its description.
  const image = page.getByRole("img", { name: "The cash sheet with invented amounts" });
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(800);

  expect(await website().published()).not.toContain(SLUG);
  await confirm(page, `Publish ${TITLE}`, "Publish it");
  await expect(page.getByRole("button", { name: `Hide ${TITLE}` })).toBeVisible({
    timeout: 15_000,
  });
  const site = website();
  expect(await site.published()).toContain(SLUG);
  // It costs money: the free download gives nothing, and the bucket has no public address.
  expect(await site.free(SLUG)).toEqual([]);
  const [folder = ""] = await site.stored("");
  const [file = ""] = await site.stored(`${folder}/files`);
  expect(file).toMatch(/\.xlsx$/);
  const path = `${folder}/files/${file}`;
  for (const address of ["public", "authenticated", "sign"]) {
    const answer = await fetch(`${site.url}/storage/v1/object/${address}/${SCHEMA}_hub/${path}`);
    expect(answer.ok, address).toBe(false);
  }
  // The address is fixed from now on.
  await page.reload();
  await expect(texts.getByLabel("Address")).toHaveCount(0);
});

test("an order gives the buyer a personal link, and a reference works once", async ({ page }) => {
  await open(page, "/hub/orders");
  const fill = async (reference: string) => {
    await page.getByRole("button", { name: "New order" }).click();
    const dialog = page.getByRole("dialog", { name: "New order" });
    await dialog.getByLabel("Tool").selectOption({ label: `${TITLE}, $9.00` });
    await dialog.getByLabel("Buyer's name").fill("Musu Kollie");
    await dialog.getByLabel("WhatsApp number").fill("0770000012");
    await dialog.getByLabel("Payment reference").fill(reference);
    await dialog.getByRole("button", { name: "Make the order" }).click();
    return dialog;
  };
  const dialog = await fill("PP-2612.0099");
  await expect(dialog.getByText(/look at your account|saw this money|money/i).last()).toBeVisible();
  await dialog.getByLabel("I saw this money in our account").check();
  await dialog.getByRole("button", { name: "Make the order" }).click();
  const sent = await shownLink(page);
  expect(sent.message).toContain(TITLE);
  expect(sent.message).toContain("US$9.00");
  orderNumber = /BH-\d\d-\d\d-\d{3}/.exec(sent.message)?.[0] ?? "";
  expect(orderNumber).not.toBe("");
  sold = sent.token;
  await expect(sent.dialog.getByRole("link", { name: "Send on WhatsApp" })).toHaveAttribute(
    "href",
    /^https:\/\/wa\.me\/231770000012\?text=/,
  );
  await page.keyboard.press("Escape");

  // Looking uses nothing up; only a download does.
  const site = website();
  expect(await site.link(sold)).toMatchObject({ state: "ready", left: 5 });
  expect(await site.download(sold)).toHaveLength(1);
  expect(await site.link(sold)).toMatchObject({ state: "ready", left: 4 });

  // The same payment, written in another way.
  const again = await fill("pp 2612 0099");
  await again.getByLabel("I saw this money in our account").check();
  await again.getByRole("button", { name: "Make the order" }).click();
  await expect(again.getByText(/reference is already used/i)).toBeVisible();
});

test("a corrected version shows who needs it, and a new link stops the old one", async ({
  page,
}) => {
  await openTool(page);
  const form = page.getByRole("form", { name: "Upload a new version" });
  await form.getByLabel("Upload a new version").setInputFiles(workbook("second"));
  await form.getByLabel("What changed").fill("A wrong total");
  await form.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(page.getByRole("list", { name: "Versions" })).toContainText("Version 2", {
    timeout: 20_000,
  });
  const buyers = page.getByRole("region", { name: "Buyers with an older version" });
  await expect(buyers).toContainText("Musu Kollie");
  await buyers.getByRole("button", { name: new RegExp(orderNumber) }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Make the link" }).click();
  const renewed = await shownLink(page);
  expect(renewed.message).toContain("corrected");
  const site = website();
  expect(await site.link(sold)).toBeNull();
  expect(await site.download(sold)).toEqual([]);
  expect(await site.download(renewed.token)).toHaveLength(1);
  sold = renewed.token;
  await page.keyboard.press("Escape");
  await expect(buyers).toHaveCount(0);
  // Both versions stay available to the owner.
  for (const version of [1, 2]) {
    const link = page.getByRole("link", { name: `Download version ${version}` });
    const answer = await page.request.get((await link.getAttribute("href")) ?? "");
    expect(answer.ok()).toBe(true);
    expect((await answer.body()).subarray(0, 2).toString()).toBe("PK");
  }
});

test("a signed-out person gets no file, picture or preview", async ({ page, browser }) => {
  await openTool(page);
  const file = await page.getByRole("link", { name: "Download version 1" }).getAttribute("href");
  const image = await page.locator('img[src*="/pictures/"]').first().getAttribute("src");
  const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  for (const path of [file, image, `${new URL(page.url()).pathname}/preview`]) {
    const answer = await visitor.request.get(new URL(path ?? "", page.url()).href, {
      maxRedirects: 0,
    });
    expect([302, 303, 307, 401, 403, 404], path ?? "").toContain(answer.status());
    expect(answer.headers()["location"] ?? "/login", path ?? "").toContain("/login");
  }
  await visitor.close();
});

for (const width of widths) {
  test(`the three screens are accessible and fit at ${width}px`, async ({ page }, testInfo) => {
    await setWidth(page, width);
    for (const [name, go] of [
      ["tools", () => open(page, "/hub")],
      ["tool", () => openTool(page)],
      ["orders", () => open(page, "/hub/orders")],
    ] as const) {
      await go();
      await check(page);
      if (width === 390 || width === 1440)
        await saveScreenshot(page, testInfo, `admin-hub-${name}-${width}`);
    }
    await page.getByRole("button", { name: "New order" }).click();
    await check(page);
    if (width === 390) await saveScreenshot(page, testInfo, `admin-hub-new-order-${width}`);
  });
}

test("a refund stops the link, and a sold tool can only be hidden", async ({ page }) => {
  await open(page, "/hub/orders");
  await confirm(page, `Mark ${orderNumber} as refunded`, "Mark as refunded", "The file was wrong");
  await expect(page.getByText("Refunded: The file was wrong")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: `New link for ${orderNumber}` })).toHaveCount(0);
  const site = website();
  expect(await site.link(sold)).toMatchObject({ state: "refunded" });
  expect(await site.download(sold)).toEqual([]);

  await openTool(page);
  await expect(page.getByRole("button", { name: `Delete ${TITLE}` })).toHaveCount(0);
  await confirm(page, `Hide ${TITLE}`, "Hide it");
  await expect(page.getByRole("button", { name: `Publish ${TITLE}` })).toBeVisible({
    timeout: 15_000,
  });
  expect(await site.published()).not.toContain(SLUG);
});

test("a tool nobody bought can be deleted", async ({ page }) => {
  await open(page, "/hub");
  await page.getByRole("button", { name: "Add a tool" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a tool" });
  await dialog.getByLabel("Title").fill("Short lived tool");
  await dialog.getByRole("button", { name: "Add as a draft" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Short lived tool" })).toBeVisible({
    timeout: 15_000,
  });
  await page.waitForLoadState("networkidle");
  await confirm(page, "Delete Short lived tool", "Delete it for good");
  await expect(page.getByRole("heading", { level: 1, name: "Business Hub" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText("The tool and its files are deleted.")).toBeVisible();
  await expect(page.getByText("Short lived tool")).toHaveCount(0);
});
