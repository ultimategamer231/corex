import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  setWidth,
  widths,
} from "../helpers";
import { atStep, box, fillDetails, goStep } from "./cv";
import { press, title } from "./invoices";
import { keptForOffline, leaks, notAllowed, warmed, watchedBrowser } from "./network";
import { openPdf } from "./pdf";
import { download, goodLogo, smallPhone } from "./qr";

const flat = (text = "") => text.replace(/\s+/g, " ");

test.describe("on a phone", () => {
  test.use(smallPhone);

  test("ten steps make a CV with real text (TOOL-05, TOOL-14)", async ({ page, browser }) => {
    await page.goto("/cv");
    await expect(page.getByText("Step 1 of 10")).toBeVisible();
    // TOOL-15: nothing asks for them, and the page says why.
    await expect(page.getByText(/your ID number, religion, tribe or marital status/)).toBeVisible();
    await fillDetails(page);
    await press(page, "Next: Summary");
    await atStep(page, "Summary");
    await expect(page.locator("#step")).toBeFocused();
    await press(page, "I am good at");
    await page.keyboard.type("counting money");
    await press(page, "Next: Work");
    await box(page, "Job").fill("Cashier");
    await box(page, "Company and place").fill("Bright Harbor Trading, Monrovia");
    await box(page, "From").fill("June 2021");
    await box(page, "To").fill("Today");
    await press(page, "8 more");
    await press(page, "Served");
    await page.keyboard.type("about 90 customers a day");
    await press(page, "Trained");
    await page.keyboard.type("three new cashiers");
    await expect(box(page, "What you did")).toHaveValue(
      "Served about 90 customers a day\nTrained three new cashiers",
    );
    await press(page, "Next: Education");
    await press(page, "WASSCE");
    await box(page, "School and place").fill("Riverside High School");
    await box(page, "Year").fill("2018");
    await press(page, "Next: Skills");
    await press(page, "Cash handling");
    await press(page, "Excel");
    await press(page, "Cash handling");
    await expect(box(page, "Your skills, one on each line")).toHaveValue("Excel");
    await press(page, "Next: Certificates");
    await press(page, "Next: Languages");
    await press(page, "Kpelle");
    await press(page, "first language");
    await press(page, "Next: Volunteer work");
    await press(page, "Next: References");
    await box(page, "Name").fill("Mr. Peter Flomo");
    // The tenth step is hidden until somebody wants it.
    await press(page, "See your CV");
    await title(page, "Your CV is ready");
    const { name, file } = await download(page);
    expect(name).toBe("Mary-Doe-CV.pdf");
    const pages = await openPdf(browser, file);
    expect(pages).toHaveLength(1);
    const text = flat(pages[0]?.text);
    const places = [
      "Mary Doe",
      "I am good at counting money",
      "Cashier",
      "June 2021 to today",
      "Served about 90 customers a day",
      "WASSCE",
      "Excel",
      "Kpelle, first language",
      "Mr. Peter Flomo",
      "Made with Corex Tools",
    ].map((words) => text.indexOf(words));
    expect(places, text).not.toContain(-1);
    expect(places).toEqual(places.toSorted((a, b) => a - b));
    // An empty part leaves no title behind.
    expect(text).not.toContain("Certificates");
    await title(page, "Your CV is saved");
    await expect(page.getByText("Good luck with your application.")).toBeVisible();
    // Never an advertisement after a CV.
    await expect(page.getByRole("main").getByText(/Corex website|Business Hub/)).toHaveCount(0);
  });

  test("jobs: add, move, remove, and one of them open", async ({ page }) => {
    await page.goto("/cv");
    await fillDetails(page);
    await goStep(page, "Work");
    for (const [i, job] of ["Cashier", "Driver", "Cook"].entries()) {
      if (i) {
        await press(page, "Add another job");
        await expect(box(page, "Job")).toBeFocused();
      }
      await box(page, "Job").fill(job);
    }
    const jobs = page.getByRole("list").filter({ has: page.getByLabel("Job", { exact: true }) });
    const order = () =>
      jobs
        .getByRole("listitem")
        .evaluateAll((all) =>
          all.map((one) => one.getAttribute("aria-label") ?? one.querySelector("b")?.textContent),
        );
    expect(await order()).toEqual(["Cashier", "Driver", "Cook"]);
    await press(page, "Move Driver up");
    expect(await order()).toEqual(["Driver", "Cashier", "Cook"]);
    await press(page, "Move Cashier down");
    // The open one stays open wherever it goes.
    expect(await order()).toEqual(["Driver", "Cook", "Cashier"]);
    await expect(box(page, "Job")).toHaveValue("Cook");
    // The keyboard moves one job on and on, and the cursor stays with it.
    await page.getByRole("button", { name: "Move Cashier up" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Move Cashier up" })).toBeFocused();
    await page.keyboard.press("Enter");
    expect(await order()).toEqual(["Cashier", "Driver", "Cook"]);
    await expect(page.getByRole("button", { name: "Move Cashier down" })).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    expect(await order()).toEqual(["Driver", "Cook", "Cashier"]);
    await expect(box(page, "Job")).toHaveValue("Cook");
    await press(page, "Remove");
    expect(await order()).toEqual(["Driver", "Cashier"]);
    await expect(page.getByRole("button", { name: "Add another job" })).toBeFocused();
    await jobs.getByText("Cashier").click();
    await expect(box(page, "Job")).toHaveValue("Cashier");
    await expect(box(page, "Job")).toBeFocused();
  });

  test("steps can be moved and hidden, and a hidden one is skipped", async ({ page }) => {
    await page.goto("/cv");
    await fillDetails(page);
    await goStep(page, "Move or hide steps");
    const sheet = page.getByRole("dialog", { name: "Move or hide steps" });
    await sheet.getByRole("button", { name: "Move Education up" }).click();
    await expect(sheet.getByText("Education is number 2 now.")).toBeAttached();
    await sheet.getByRole("button", { name: "Show Summary" }).click();
    await expect(sheet.getByRole("button", { name: "Show Summary" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
    await sheet.getByRole("button", { name: "Done" }).click();
    await expect(sheet).toBeHidden();
    await press(page, "Next: Education");
    await press(page, "Next: Work");
    await goStep(page, "Summary");
    await expect(page.getByText("This part is hidden. It does not show on your CV.")).toBeVisible();
    await press(page, "Show it");
    await expect(page.getByText("This part is hidden.")).toBeHidden();
    await goStep(page, "References");
    await press(page, "Add a section of your own");
    await atStep(page, "Your own section");
    await press(page, "Hobbies");
    await expect(box(page, "Title")).toHaveValue("Hobbies");
  });

  test("tips lead to their box; only the name is a must (TOOL-07)", async ({ page }) => {
    await page.goto("/cv");
    await box(page, "Phone").fill("123");
    await goStep(page, "See your CV");
    await atStep(page, "Your details");
    await expect(page.getByText("Type your name.")).toBeVisible();
    await expect(box(page, "Your name")).toBeFocused();
    await page.keyboard.type("Mary Doe");
    await expect(page.getByText("Type your name.")).toBeHidden();
    // Nothing is said about a number while the person may still be typing it.
    await expect(page.getByText(/It looks too short/)).toBeHidden();
    await goStep(page, "Work");
    for (const [i, job] of [
      ["Cashier", "2024", "Today"],
      ["Driver", "2019", "2017"],
    ].entries()) {
      if (i) await press(page, "Add another job");
      await box(page, "Job").fill(job[0] ?? "");
      await box(page, "From").fill(job[1] ?? "");
      await box(page, "To").fill(job[2] ?? "");
    }
    await goStep(page, "See your CV");
    await title(page, "Your CV is ready");
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
    await press(page, /The end comes before the start/);
    await atStep(page, "Work");
    await expect(box(page, "Job")).toHaveValue("Driver");
    await expect(box(page, "To")).toBeFocused();
    await expect(page.getByText(/The end comes before the start/)).toBeVisible();
    await goStep(page, "See your CV");
    await press(page, /It looks too short/);
    await expect(box(page, "Phone")).toBeFocused();
  });

  test("every text of the page changes with a tap, titles too (TOOL-18)", async ({
    page,
    browser,
  }) => {
    await page.goto("/cv");
    await fillDetails(page);
    await goStep(page, "Work");
    await box(page, "Job").fill("Cashier");
    await goStep(page, "See your CV");
    await page.getByText("Texts on your CV").click();
    await page.getByRole("button", { name: /^Title “Work”/ }).click();
    const text = page.getByRole("dialog").getByRole("textbox");
    await text.fill("What I have done");
    await press(page, "Done");
    await expect(page.getByRole("dialog")).toBeHidden();
    const paper = page.getByRole("button", { name: /Tap a text to change it/ });
    const place = await paper.boundingBox();
    if (!place) throw new Error("no page");
    await paper.click({ position: { x: place.width * 0.15, y: place.height * 0.065 } });
    await expect(text).toHaveValue("Mary Doe");
    await text.fill("Mary K. Doe");
    await press(page, "Done");
    await expect(
      page.getByText("Mary-K.-Doe-CV.pdf").or(page.getByText("Mary-K-Doe-CV.pdf")),
    ).toBeVisible();
    const { file } = await download(page);
    const shown = flat((await openPdf(browser, file))[0]?.text);
    expect(shown).toContain("What I have done");
    expect(shown).toContain("Mary K. Doe");
  });

  test("a look chosen before the first word, with its own order (TOOL-19)", async ({
    page,
    browser,
  }) => {
    await page.goto("/cv");
    await goStep(page, "Choose a look");
    await title(page, "Choose a look");
    await expect(page.getByText(/Mary Doe is invented/)).toBeVisible();
    await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(16);
    await press(page, "Student");
    await press(page, "Use this look");
    await atStep(page, "Your details");
    // Nothing of the invented person is left behind.
    await expect(box(page, "Your name")).toHaveValue("");
    await fillDetails(page);
    await press(page, "Next: Summary");
    await box(page, "About you, in two or three sentences").fill("I learn fast.");
    await press(page, "Next: Education");
    await press(page, "Next: Work");
    await box(page, "Job").fill("Class treasurer");
    await goStep(page, "See your CV");
    await expect(page.getByText("Student", { exact: true })).toBeVisible();
    await press(page, "Choose a look");
    await expect(page.getByText(/Your own CV in every look/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Student" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await press(page, "Modern");
    await press(page, "Use this look");
    await title(page, "Your CV is ready");
    const { file } = await download(page);
    const text = flat((await openPdf(browser, file))[0]?.text);
    // The name stands in the side here, and is still the first word of the file.
    expect(text.trim()).toMatch(/^Mary Doe/);
    expect(text).toContain("Contact");
    expect(text).toContain("Class treasurer");
  });

  test("letters, headings, size, a photo and three numbers (TOOL-05)", async ({
    page,
    browser,
  }) => {
    await page.goto("/cv");
    await fillDetails(page);
    await goStep(page, "Choose a look");
    await press(page, "Results first");
    await press(page, "Use this look");
    await box(page, "Number 1").fill("38");
    await box(page, "What number 1 says").fill("people in my team");
    await page.getByLabel("Add a photo").check();
    await page.getByLabel("Choose a photo").setInputFiles(goodLogo);
    await expect(page.getByText("Tap to choose another one")).toBeVisible();
    await page.getByText("Letters and headings").click();
    await press(page, "Like a book");
    await press(page, "Shaded");
    await press(page, "Large");
    await press(page, "Word To change later in Word. The look is simpler.");
    await expect(page.getByText(/Your photo is only in the PDF/)).toBeVisible();
    await press(page, "PDF To send or print. It looks the same everywhere.");
    const { file } = await download(page);
    const [first] = await openPdf(browser, file);
    expect(flat(first?.text)).toMatch(/38 ?people in my team/);
    expect(file.toString("latin1")).toContain("/Subtype/Image");
    // It is all kept, and one tap on the same page takes the photo away again.
    await page.reload();
    await press(page, /^Change your CV/);
    await goStep(page, "See your CV");
    await expect(box(page, "Number 1")).toHaveValue("38");
    await page.getByLabel("Add a photo").uncheck();
    await expect(page.getByText("Tap to choose another one")).toBeHidden();
    expect((await download(page)).file.toString("latin1")).not.toContain("/Subtype/Image");
  });

  test("a Word file with every word, and good luck after it (TOOL-20)", async ({ page }) => {
    await page.goto("/cv");
    await fillDetails(page, "Kpɛlɛ & Ŋaŋa");
    await goStep(page, "Skills");
    await box(page, "Your skills, one on each line").fill("Farming\nCounting <stock>");
    await goStep(page, "See your CV");
    await press(page, "Word To change later in Word. The look is simpler.");
    await expect(page.getByText(/^Word file, A4, \d+ KB$/)).toBeVisible();
    const { name, file } = await download(page);
    expect(name).toBe("Kpele-Nganga-CV.docx");
    expect(file.subarray(0, 2).toString()).toBe("PK");
    // The texts in it are not packed, so they can be read as they are.
    const text = file.toString("utf8");
    expect(text).toContain("Kpɛlɛ &amp; Ŋaŋa");
    expect(text).toContain("Farming, Counting &lt;stock&gt;");
    expect(text).toContain("Made with Corex Tools, tools.corexlr.com");
    await title(page, "Your CV is saved");
    await expect(page.getByText("Good luck with your application.")).toBeVisible();
    await expect(page.getByRole("main").getByText(/Corex website|Business Hub/)).toHaveCount(0);
  });

  test("the front page and /cv lead back to the step; it works without internet (TOOL-03, TOOL-04)", async ({
    page,
    browser,
  }) => {
    await page.goto("/");
    await keptForOffline(page, "/");
    await page.goto("/cv");
    await keptForOffline(page, "/cv");
    await warmed(page);
    await page.context().setOffline(true);
    await fillDetails(page, "Kpɛlɛ Ŋaŋa");
    await goStep(page, "Skills");
    await box(page, "Your skills, one on each line").fill("Farming");
    await page.goto("/");
    await page.getByRole("link", { name: /CV of Kpɛlɛ Ŋaŋa Step 5 of 10: Skills/ }).click();
    await atStep(page, "Skills");
    await expect(box(page, "Your skills, one on each line")).toHaveValue("Farming");
    await goStep(page, "See your CV");
    const { file } = await download(page);
    expect(flat((await openPdf(browser, file))[0]?.text)).toContain("Kpɛlɛ Ŋaŋa");
    // The other looks and the Word file work without internet too.
    await press(page, /^Change your CV/);
    await goStep(page, "Choose a look");
    await press(page, "Timeline");
    await press(page, "Use this look");
    await press(page, "Word To change later in Word. The look is simpler.");
    expect((await download(page)).file.toString("utf8")).toContain("Kpɛlɛ Ŋaŋa");
    await press(page, "Clear everything");
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText("CV of Kpɛlɛ Ŋaŋa")).toBeVisible();
    await sheet.getByRole("button", { name: "Clear everything" }).click();
    await title(page, "Write your CV");
    await expect(box(page, "Your name")).toHaveValue("");
    await atStep(page, "Your details");
  });

  test("nothing of a CV leaves the phone (TOOL-01)", async ({ browser, baseURL }) => {
    const watch = await watchedBrowser(browser, { ...smallPhone, baseURL });
    const page = await watch.context.newPage();
    const words = ["Zebra-4417", "Zebra-5528", "zebra-6639", "Zebra-7740"];
    await page.goto("/cv");
    await fillDetails(page, `Name ${words[0]}`);
    await box(page, "Email (optional)").fill(`${words[2]}@mail.example`);
    await goStep(page, "Work");
    await box(page, "Job").fill(words[1] ?? "");
    await goStep(page, "References");
    await box(page, "Name").fill(words[3] ?? "");
    await goStep(page, "Choose a look");
    await press(page, "Fresh start");
    await press(page, "Use this look");
    await page.getByLabel("Add a photo").check();
    await page.getByLabel("Choose a photo").setInputFiles(goodLogo);
    await expect(page.getByText("Tap to choose another one")).toBeVisible();
    await download(page);
    await press(page, /^Change your CV/);
    await goStep(page, "See your CV");
    await press(page, "Word To change later in Word. The look is simpler.");
    await download(page);
    await page.waitForLoadState("networkidle");
    expect(leaks(watch.sent, words)).toEqual([]);
    expect(notAllowed(watch.sent)).toEqual([]);
    await watch.close();
  });
});

test("every step and the finished page are easy to reach at every width (TOOL-08)", async ({
  page,
}) => {
  test.slow();
  await page.goto("/cv");
  await fillDetails(page);
  const check = async () => {
    for (const width of widths) {
      await setWidth(page, width);
      await expectNoHorizontalOverflow(page);
      await expectTouchTargets(page);
      if (width === 360 || width === 1440) await expectNoSeriousA11yViolations(page);
    }
  };
  for (const step of ["Work", "Education", "Languages", "References", "Your own section"]) {
    await goStep(page, step);
    await atStep(page, step);
    if (step === "Work") {
      await box(page, "Job").fill("W".repeat(80));
      await press(page, "Add another job");
    }
    if (step === "Languages") await press(page, "Kpelle");
    await check();
  }
  await goStep(page, "Choose a look");
  await title(page, "Choose a look");
  await press(page, "Results first");
  await check();
  await press(page, "Use this look");
  await title(page, "Your CV is ready");
  await page.getByLabel("Add a photo").check();
  await page.getByText("Letters and headings").click();
  await press(page, "Word To change later in Word. The look is simpler.");
  await check();
});
