// Structured data (schema.org JSON-LD) that search engines and AI assistants read to
// understand who Corex is, what it sells and where. Built from the content files only.
import { HUB_XLSX } from "@corex/core/hub";
import { about } from "@/content/about";
import { guideAuthors } from "@/content/hub/guides";
import { productOrder, products } from "@/content/products";
import { serviceOrder, services } from "@/content/services";
import { site } from "@/content/site";
import type { Guide } from "@/lib/hub/guide";
import type { HubFileTool } from "@/lib/hub/types";
import { absoluteUrl, schemaIds, siteUrl } from "@/lib/seo";

const phone = (digits: string) => `+${digits}`;

/** The company and the website, on every page (app/layout.tsx). */
export function siteGraph() {
  const ids = schemaIds();
  const base = siteUrl();
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["Organization", "ProfessionalService"],
        "@id": ids.organization,
        name: site.name,
        alternateName: site.shortName,
        url: base,
        logo: absoluteUrl("/brand/corex-logo.png"),
        image: absoluteUrl("/opengraph-image"),
        description: site.description,
        slogan: site.tagline,
        email: site.email.address,
        telephone: site.phones[0] ? phone(site.phones[0]) : undefined,
        foundingDate: String(site.foundedYear),
        address: {
          "@type": "PostalAddress",
          streetAddress: site.address.street,
          addressLocality: site.address.city,
          addressCountry: "LR",
        },
        openingHoursSpecification: {
          "@type": "OpeningHoursSpecification",
          ...site.officeHours,
        },
        areaServed: [
          { "@type": "Country", name: "Liberia" },
          { "@type": "Place", name: "West Africa" },
        ],
        contactPoint: site.phones.map((digits, i) => ({
          "@type": "ContactPoint",
          telephone: phone(digits),
          contactType: i === 0 ? "sales" : "customer support",
          areaServed: "LR",
          availableLanguage: ["English"],
        })),
        founder: about.team.members.map((m) => ({
          "@type": "Person",
          name: m.name,
          jobTitle: m.role,
          description: m.bio,
        })),
        knowsAbout: [
          "School management software",
          "College and university management systems",
          "Hospital and clinic management software",
          "Financial and accounting software",
          "Customer loyalty and digital stamp card software",
          "Church management software",
          "Hotel and guesthouse management software",
          "Offline-first web applications",
          "Custom software development",
          "AI automation",
          "IT consultancy",
        ],
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name: "Software and services",
          itemListElement: [
            ...productOrder.map((slug) => ({
              "@type": "Offer",
              itemOffered: {
                "@type": "SoftwareApplication",
                name: products[slug].name,
                url: absoluteUrl(`/software/${slug}`),
              },
            })),
            ...serviceOrder.map((slug) => ({
              "@type": "Offer",
              itemOffered: {
                "@type": "Service",
                name: services[slug].name,
                url: absoluteUrl(`/services/${slug}`),
              },
            })),
          ],
        },
        sameAs: site.social.map((s) => s.href),
      },
      {
        "@type": "WebSite",
        "@id": ids.website,
        url: base,
        name: site.name,
        description: site.description,
        inLanguage: "en",
        publisher: { "@id": ids.organization },
      },
    ],
  };
}

/** A free calculator in the Business Hub. */
export function calculatorSchema(tool: { slug: string; title: string }, description: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: tool.title,
    description,
    url: absoluteUrl(`/hub/${tool.slug}`),
    applicationCategory: "FinanceApplication",
    operatingSystem: "Any",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    publisher: { "@id": schemaIds().organization },
  };
}

/** A guide with the people who wrote it. */
export function guideSchema({ tool, copy }: Guide) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: tool.title,
    description: copy.description,
    mainEntityOfPage: absoluteUrl(`/hub/${tool.slug}`),
    image: absoluteUrl("/opengraph-image"),
    inLanguage: "en",
    dateModified: tool.updated,
    author: guideAuthors.map((name) => ({ "@type": "Person", name })),
    publisher: { "@id": schemaIds().organization },
  };
}

/** A template or handbook with its price. */
export function fileToolSchema(tool: HubFileTool) {
  return {
    "@context": "https://schema.org",
    "@type": "DigitalDocument",
    name: tool.title,
    description: tool.description,
    url: absoluteUrl(`/hub/${tool.slug}`),
    dateModified: tool.updated,
    encodingFormat: tool.file.extension === "pdf" ? "application/pdf" : HUB_XLSX,
    ...(tool.pictures[0] ? { image: absoluteUrl(tool.pictures[0].src) } : {}),
    isAccessibleForFree: tool.priceCents === 0,
    offers: {
      "@type": "Offer",
      price: (tool.priceCents / 100).toFixed(2),
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
    },
    publisher: { "@id": schemaIds().organization },
  };
}

/** The page's place in the site, matching the visible breadcrumb. */
export function breadcrumbSchema(items: readonly { label: string; href?: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.label,
      ...(item.href ? { item: absoluteUrl(item.href) } : {}),
    })),
  };
}
