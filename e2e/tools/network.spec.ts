import { expect, test } from "@playwright/test";
import { leaks, notAllowed, watchedBrowser } from "./network";

// The proof is worth nothing if the test is blind: planted leaks must be found.
const word = "PLANTED-Zebra-4417-word";

const planted: { name: string; leak: (word: string) => unknown }[] = [
  { name: "in an address", leak: (w) => fetch(`/x/${encodeURIComponent(w)}`) },
  { name: "in a question", leak: (w) => fetch(`/x?note=${btoa(`ab${w}cd`)}`) },
  { name: "in a body", leak: (w) => fetch("/x", { method: "POST", body: `{"a":"${w}"}` }) },
  { name: "in a beacon", leak: (w) => navigator.sendBeacon("/x", `a${btoa(w)}`) },
  { name: "in a header", leak: (w) => fetch("/x", { headers: { "x-note": w.toLowerCase() } }) },
  {
    name: "as a file",
    leak: (w) => {
      const form = new FormData();
      form.append("file", new Blob([new TextEncoder().encode(`%PDF ${w}`)]), "a.pdf");
      return fetch("/x", { method: "POST", body: form });
    },
  },
  {
    name: "in a picture's address",
    leak: (w) => {
      new Image().src = `/x.png?q=${[...w].reverse().join("")}`;
    },
  },
  {
    name: "from a worker",
    leak: (w) => {
      const code = `fetch("${location.origin}/x", { method: "POST", body: "${w}" })`;
      new Worker(URL.createObjectURL(new Blob([code])));
    },
  },
];

for (const { name, leak } of planted)
  test(`the leak test finds a planted leak ${name} (TOOL-01)`, async ({ browser, baseURL }) => {
    const watch = await watchedBrowser(browser, { baseURL });
    const page = await watch.context.newPage();
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    expect(leaks(watch.sent, [word])).toEqual([]);
    expect(notAllowed(watch.sent)).toEqual([]);
    await page.evaluate(leak, word);
    await expect.poll(() => leaks(watch.sent, [word]).length).toBeGreaterThan(0);
    // Without the word itself the address or the method still gives it away.
    if (!["in an address", "in a header"].includes(name))
      expect(notAllowed(watch.sent)).not.toEqual([]);
    await watch.close();
  });

test("the browser refuses to talk to other websites (TOOL-01)", async ({ browser, baseURL }) => {
  const watch = await watchedBrowser(browser, { baseURL });
  const page = await watch.context.newPage();
  await page.goto("/qr");
  const refused = await page.evaluate(() =>
    fetch("https://example.com/", { method: "POST", body: "x" }).then(
      () => false,
      () => true,
    ),
  );
  expect(refused).toBe(true);
  await page.waitForTimeout(300);
  expect(watch.sent.filter((r) => r.url.hostname === "example.com")).toEqual([]);
  await watch.close();
});
