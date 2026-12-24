import { describe, expect, it } from "vitest";
import { HUB_DEMOS, HUB_JOBS } from "@corex/core/hub";
import {
  buyerChat,
  HUB_DEMO_LABELS,
  HUB_JOB_LABELS,
  hubPrice,
  linkMessage,
  linkText,
  missingForPublishing,
  orderSchema,
  toolSchema,
  websiteUrl,
} from "./hub";

const ID = "3e1f7f0a-7a54-4a5e-9a1c-0f6f0d9d1b11";
const tool = {
  toolId: ID,
  title: "Susu tracker",
  type: "template",
  line: "A line",
  description: "",
  inside: " One \n\n Two ",
  words: "",
  job: "",
  demo: "demo-finance",
  price: "9",
  position: "10",
};
const order = {
  toolId: ID,
  buyerName: "Musu Kollie",
  buyerPhone: "0770 000 012",
  paidWith: "orange_money",
  reference: "PP2612.1",
  price: "9.00",
  paidOn: "2026-12-20",
  seen: "yes",
};
const problems = (result: ReturnType<typeof toolSchema.safeParse>) =>
  result.success ? [] : result.error.issues.map((issue) => issue.path[0]);

describe("a tool's form", () => {
  it("reads prices as whole cents and lines as a list", () => {
    expect(toolSchema.parse(tool)).toMatchObject({
      price: 900,
      inside: ["One", "Two"],
      job: null,
      demo: "demo-finance",
    });
    expect(toolSchema.parse({ ...tool, price: "0" }).price).toBe(0);
  });

  it("refuses wrong prices and addresses that are taken by the website or not an address", () => {
    for (const price of ["", "nine", "-1", "9.999", "1000.01"])
      expect(problems(toolSchema.safeParse({ ...tool, price })), price).toEqual(["price"]);
    for (const slug of ["order", "loan-calculator", "a b", "-x-", "../x", "ab"])
      expect(problems(toolSchema.safeParse({ ...tool, slug })), slug).toContain("slug");
    expect(toolSchema.parse({ ...tool, slug: "Susu-Tracker" }).slug).toBe("susu-tracker");
  });

  it("says what is missing before publishing, in the database's words", () => {
    expect(
      missingForPublishing({ line: " ", description: "", hasFile: false, hasPicture: false }),
    ).toEqual(["one line", "a description", "a file", "a picture"]);
    expect(
      missingForPublishing({ line: "a", description: "b", hasFile: true, hasPicture: true }),
    ).toEqual([]);
  });

  it("has a name for every job and demo", () => {
    expect(Object.keys(HUB_JOB_LABELS)).toEqual([...HUB_JOBS]);
    expect(Object.keys(HUB_DEMO_LABELS)).toEqual([...HUB_DEMOS]);
  });
});

describe("an order", () => {
  it("needs the money to be seen, a usable number and a reference", () => {
    expect(orderSchema.parse(order)).toMatchObject({ buyerPhone: "+231770000012", price: 900 });
    for (const [key, value] of [
      ["seen", undefined],
      ["buyerPhone", "12"],
      ["reference", " .. "],
      ["price", "0"],
      ["paidWith", "gold"],
      ["paidOn", "yesterday"],
    ] as const) {
      const result = orderSchema.safeParse({ ...order, [key]: value });
      expect(result.success ? [] : result.error.issues.map((i) => i.path[0]), key).toEqual([key]);
    }
  });

  it("writes a message with the order, the tool, the amount and the link", () => {
    const message = {
      buyerName: "Musu Kollie",
      number: "BH-26-12-001",
      title: "Susu tracker",
      cents: 900,
      link: "https://corexlr.com/hub/order/abc",
    };
    const text = linkMessage(message);
    for (const part of ["Hello Musu,", "BH-26-12-001", "Susu tracker", "US$9.00", message.link])
      expect(text).toContain(part);
    expect(linkMessage({ ...message, corrected: true })).toContain("we corrected Susu tracker");
    expect(buyerChat("+231770000012", "a & b")).toBe("https://wa.me/231770000012?text=a%20%26%20b");
  });

  it("says whether a link still works", () => {
    const now = new Date("2026-12-24T12:00:00Z");
    const link = { expires_at: "2026-12-30T00:00:00Z", downloads: 2 };
    expect(linkText(link, now)).toEqual({ works: true, text: "2 of 5 downloads used" });
    expect(linkText({ ...link, downloads: 5 }, now).works).toBe(false);
    expect(linkText({ ...link, expires_at: "2026-12-24T12:00:00Z" }, now).works).toBe(false);
    expect(linkText(null, now).works).toBe(false);
  });
});

it("writes prices and the website's address", () => {
  expect([hubPrice(0), hubPrice(900), hubPrice(100_000)]).toEqual([
    "Free",
    "US$9.00",
    "US$1,000.00",
  ]);
  expect(websiteUrl("")).toBe("https://corexlr.com");
  expect(websiteUrl("example.com")).toBe("https://example.com");
});
