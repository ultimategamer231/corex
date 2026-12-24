import type { DemoChoice } from "@/components/try-demo";
import { type Demo, type Product, productOrder, products } from "@/content/products";
import { whatsappLink } from "./contact";

/** Root domain for demo subdomains (SPEC.md 11.1): corexlr.com unless set (owner, 2026-11-11). */
export function rootDomain(env: Record<string, string | undefined> = process.env): string {
  return env.NEXT_PUBLIC_ROOT_DOMAIN?.trim() || "corexlr.com";
}

/**
 * Host of one demo: `<subdomain>.<root domain>`, or NEXT_PUBLIC_DEMO_HOST_PATTERN with
 * `{subdomain}` replaced, for demos hosted before the domain exists
 * (for example `corex-{subdomain}.vercel.app`).
 */
export function demoHost(
  demo: Pick<Demo, "subdomain">,
  env: Record<string, string | undefined> = process.env,
): string {
  const pattern = env.NEXT_PUBLIC_DEMO_HOST_PATTERN?.trim();
  if (pattern) return pattern.replaceAll("{subdomain}", demo.subdomain);
  return `${demo.subdomain}.${rootDomain(env)}`;
}

/** The demo's sign-in page, where the visitor chooses who to be (SPEC.md 11.2). */
export function demoUrl(
  demo: Pick<Demo, "subdomain">,
  env?: Record<string, string | undefined>,
): string {
  return `https://${demoHost(demo, env)}/login`;
}

/** What a demo's button does: open it, or ask for a demonstration while it is not online. */
export function demoLink(
  product: Pick<Product, "name">,
  demo: Demo,
  label: string = demo.button,
): { href: string; label: string } {
  if (!demo.soon) return { href: demoUrl(demo), label };
  return {
    href: whatsappLink(`Hello Corex, I would like a demonstration of ${product.name}.`),
    label: "Ask for a demonstration",
  };
}

/** The systems offered by "Try a live demo", each with its main demo. */
export function demoChoices(env?: Record<string, string | undefined>): DemoChoice[] {
  return productOrder
    .filter((slug) => !products[slug].demos[0].soon)
    .map((slug) => {
      const { name, audience, demos } = products[slug];
      return { slug, name, audience, href: demoUrl(demos[0], env) };
    });
}

/** The demo at a subdomain, with its product and its link; undefined when there is none. */
export function demoBySubdomain(subdomain: string) {
  for (const slug of productOrder) {
    const product = products[slug];
    const demo = product.demos.find((d) => d.subdomain === subdomain);
    if (demo) return { product, demo, link: demoLink(product, demo) };
  }
  return undefined;
}
