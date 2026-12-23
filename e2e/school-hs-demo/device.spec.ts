// What stays on a device in the High School demo: pages for use offline, never a
// document (SPEC.md 10.2; docs/audits/school-upgrade.md).
import { expect, test } from "@playwright/test";
import { demoLogin } from "../demo";
import { HOME, open } from "../school/helpers";

const logInAs = demoLogin({ demo: "highschool", home: HOME });

test("report cards, ID cards and exports are never kept on the device", async ({ page }) => {
  await logInAs(page, "Principal");
  // Wait until the service worker controls the page, so later requests go through it.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }),
      );
    }
  });
  await open(page, "/students?q=Kebeh+Doe");
  await page.getByRole("link", { name: "Kebeh Doe" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Kebeh Doe" })).toBeVisible();
  const student = new URL(page.url()).pathname.split("/").at(-1) ?? "";
  const card = await page.evaluate(async (id) => {
    const profile = await (await fetch(`/students/${id}?tab=documents`)).text();
    return /\/reports\/report-card\/[0-9a-f-]+\/[0-9a-f-]+/.exec(profile)?.[0] ?? "";
  }, student);
  expect(card).toContain(student);

  const documents = [
    card,
    `/reports/id-cards?student=${student}`,
    "/students/export",
    "/payments/export",
  ];
  const types = await page.evaluate(async (paths) => {
    const out: (string | null)[] = [];
    for (const path of paths) {
      const response = await fetch(path);
      await response.arrayBuffer();
      out.push(response.headers.get("Content-Type"));
    }
    return out;
  }, documents);
  expect(types.slice(0, 2)).toEqual(["application/pdf", "application/pdf"]);
  for (const type of types.slice(2)) expect(type).toContain("spreadsheet");

  await open(page, "/calendar");
  const kept = () =>
    page.evaluate(async () => {
      const found: { path: string; type: string }[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          const type = (await cache.match(request))?.headers.get("Content-Type") ?? "";
          found.push({ path: new URL(request.url).pathname, type });
        }
      }
      return found;
    });
  // The page itself is kept, so the device does store things by now.
  await expect.poll(async () => (await kept()).map((k) => k.path)).toContain("/calendar");
  const list = await kept();
  expect(list.filter((k) => /pdf|spreadsheet/.test(k.type))).toEqual([]);
  const addresses = documents.map((d) => d.replace(/\?.*/, ""));
  expect(list.filter((k) => addresses.includes(k.path))).toEqual([]);
});
