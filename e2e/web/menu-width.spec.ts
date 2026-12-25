import { expect, test } from "@playwright/test";

// Some computers round every letter to whole pixels, GitHub's among them, and that makes the
// menu about 35px wider. Playwright's usual flag turns the rounding off; here it is on, so the
// widest menu is tested on every computer.
test.use({
  launchOptions: {
    ignoreDefaultArgs: ["--font-render-hinting=none"],
    args: ["--font-render-hinting=full"],
  },
});

/** Pixels that must stay free between the menu and the buttons, on top of the usual gap. */
const SPARE = 8;

test("the website's menu fits on one line at every width, with and without Our work", async ({
  page,
}) => {
  for (const width of [1024, 1100, 1279, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/pricing");
    const nav = page.getByRole("navigation", { name: "Main" });

    // The rounding is really on: letters at 100 times the size show their true width.
    const wider = await nav.evaluate(async (element) => {
      await document.fonts.ready;
      const span = document.createElement("span");
      span.textContent = "Software Services Business Hub";
      span.style.cssText =
        "position:absolute;visibility:hidden;white-space:nowrap;font-size:15px;font-weight:600";
      element.append(span);
      const drawn = span.getBoundingClientRect().width;
      span.style.fontSize = "1500px";
      const real = span.getBoundingClientRect().width / 100;
      span.remove();
      return drawn - real;
    });
    expect(wider, "letters are rounded to whole pixels").toBeGreaterThan(2);

    for (const withWork of [false, true]) {
      // "Our work" shows once a project is published. This is the menu it then has.
      if (withWork)
        await nav.evaluate((element) => {
          element.dataset.full = "true";
          element.querySelector('a[href="/"]')?.remove();
          const pricing = element.querySelector('a[href="/pricing"]');
          const work = pricing?.cloneNode(true) as HTMLElement;
          work.textContent = "Our work";
          pricing?.before(work);
        });
      const menu = await nav.evaluate((element) => {
        const bar = element.parentElement as HTMLElement;
        const actions = (element.nextElementSibling as HTMLElement).getBoundingClientRect();
        const style = getComputedStyle(bar);
        const edge = bar.getBoundingClientRect().right - parseFloat(style.paddingRight);
        const between = actions.left - element.getBoundingClientRect().right;
        return {
          spare: between - parseFloat(style.columnGap) - Math.max(0, actions.right - edge),
          tallest: Math.max(
            ...[...element.querySelectorAll("a, button")].map((e) => e.clientHeight),
          ),
        };
      });
      const where = `${width}px, Our work ${withWork}`;
      expect(menu.spare, where).toBeGreaterThanOrEqual(SPARE);
      expect(menu.tallest, where).toBe(44);
    }
  }
});
