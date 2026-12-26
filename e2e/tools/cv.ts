import { expect, type Page } from "@playwright/test";

export const box = (page: Page, name: string) => page.getByLabel(name, { exact: true });

/** The step that is open, read from the list of steps. */
export async function atStep(page: Page, name: string) {
  await expect(page.locator("#step")).toHaveText(name);
}

export async function goStep(page: Page, name: string) {
  const all = page.getByRole("button", { name: /All steps/ });
  if ((await all.isVisible()) && (await all.getAttribute("aria-expanded")) === "false")
    await all.click();
  await page
    .getByRole("navigation", { name: "Steps" })
    .getByRole("button", { name: new RegExp(`^${name}( Has words| Hidden)?$`) })
    .click();
}

export async function fillDetails(page: Page, name = "Mary Doe") {
  await box(page, "Your name").fill(name);
  await box(page, "Your job, or the work you look for").fill("Accounts Clerk");
  await box(page, "Phone").fill("+231 77 000 0142");
  await box(page, "Email (optional)").fill("mary.doe@mail.example");
}
