import { DEMOS } from "@corex/core/demo";
import { describe, expect, it } from "vitest";
import { productOrder, products } from "@/content/products";
import { demoChoices, demoLink, demoUrl } from "./demo";

describe("demo links", () => {
  const [highSchool, college] = products.school.demos;

  it("name exactly the roles the demo sign-in pages offer (SPEC.md 11.2)", () => {
    const labels = (name: keyof typeof DEMOS) => DEMOS[name].accounts.map((a) => a.label);
    expect(highSchool.roles).toEqual(labels("highschool"));
    expect(college?.roles).toEqual(labels("college"));
    expect(products.clinic.demos[0].roles).toEqual(labels("clinic"));
    expect(products.finance.demos[0].roles).toEqual(labels("finance"));
    expect(products.loyalty.demos[0].roles).toEqual(labels("loyalty"));
    expect(products.church.demos[0].roles).toEqual(labels("church"));
    expect(products.hotel.demos[0].roles).toEqual(labels("hotel"));
  });

  it("go straight to the demo's sign-in page", () => {
    expect(demoUrl(highSchool, { NEXT_PUBLIC_ROOT_DOMAIN: "corex.lr" })).toBe(
      "https://demo-school.corex.lr/login",
    );
  });

  it("never point at a demo that is not online yet", () => {
    const demo = { ...products.loyalty.demos[0], soon: "We bring it to you." };
    const link = demoLink(products.loyalty, demo);
    expect(link.label).toBe("Ask for a demonstration");
    expect(link.href).toMatch(/^https:\/\/wa\.me\//);
    const { soon: _, ...online } = demo;
    expect(demoLink(products.loyalty, online)).toMatchObject({
      label: "Try the Loyalty demo",
      href: expect.stringMatching(/^https:\/\/demo-loyalty\./) as unknown,
    });
  });

  it("offer every system, with the High School demo for School", () => {
    const choices = demoChoices({ NEXT_PUBLIC_ROOT_DOMAIN: "corex.lr" });
    expect(choices.map((c) => c.slug)).toEqual(
      productOrder.filter((slug) => !products[slug].demos[0].soon),
    );
    expect(choices[0]?.href).toBe("https://demo-school.corex.lr/login");
  });

  it("follow the host pattern while demos run without the domain", () => {
    const env = {
      NEXT_PUBLIC_ROOT_DOMAIN: "corex.lr",
      NEXT_PUBLIC_DEMO_HOST_PATTERN: "corex-{subdomain}.vercel.app",
    };
    expect(demoUrl(products.clinic.demos[0], env)).toBe(
      "https://corex-demo-clinic.vercel.app/login",
    );
  });
});
