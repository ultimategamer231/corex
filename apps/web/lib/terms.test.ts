import { HUB_LINK_DAYS, HUB_LINK_DOWNLOADS } from "@corex/core/hub";
import { describe, expect, it } from "vitest";
import { fileCopy, orderPage } from "@/content/hub/files";
import { type LegalBlock, legalDocs, legalOrder, legalUpdated } from "@/content/legal";
import { orList, paymentMethods, waysToPay } from "@/content/pricing";

const words = (body: LegalBlock[]) =>
  body.map((block) => (typeof block === "string" ? block : block.list.join(" "))).join(" ");
const section = (heading: string) => {
  const found = legalDocs.terms.sections.find((s) => s.heading === heading);
  if (!found) throw new Error(`The Terms have no section "${heading}"`);
  return words(found.body);
};

describe("Terms, Pricing and the Business Hub agree", () => {
  it("name the same ways to pay", () => {
    const [buy, pay] = fileCopy.buying.steps(900);
    expect(buy?.text).toContain("how to pay");
    for (const way of waysToPay.liberia) {
      expect(section("Payments")).toContain(way);
      expect(paymentMethods.join()).toContain(way);
      expect(pay?.text).toContain(way);
    }
    for (const way of waysToPay.abroad) {
      expect(section("Payments")).toContain(way);
      expect(paymentMethods.join()).toContain(way);
    }
    expect(orList(["a", "b", "c"])).toBe("a, b or c");
    expect(orList(["a"])).toBe("a");
  });

  it("make the 7 days for files an exception where refunds are refused", () => {
    const payments = section("Payments");
    const refusal = payments.indexOf("not refunded for work that has been delivered");
    expect(refusal).toBeGreaterThan(0);
    expect(payments.indexOf("There is one exception")).toBeGreaterThan(refusal);
    expect(payments).toContain("within 7 days, we fix it or return your money");
    const headings = legalDocs.terms.sections.map((s) => s.heading);
    expect(headings[headings.indexOf("Payments") + 1]).toBe("Files from the Business Hub");
  });

  it("say the same about returns and download links", () => {
    const files = section("Files from the Business Hub");
    expect(files).toContain("within 7 days");
    expect(orderPage.broken).toContain("within 7 days");
    const link = `${HUB_LINK_DAYS} days and ${HUB_LINK_DOWNLOADS} downloads`;
    expect(files).toContain(link);
    expect(fileCopy.buying.steps(900)[2]?.text).toContain(link);
    expect(legalDocs.terms.sections.filter((s) => s.id === "files")).toHaveLength(1);
    expect(fileCopy.privacy.href).toBe("/legal/terms#files");
  });

  it("keep the date in both forms equal and the descriptions short", () => {
    expect(
      new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(
        new Date(legalUpdated.iso),
      ),
    ).toBe(legalUpdated.label);
    for (const slug of legalOrder)
      expect(legalDocs[slug].description.length, slug).toBeLessThanOrEqual(160);
  });
});
