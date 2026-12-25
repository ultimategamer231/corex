/**
 * Company details used across the website (SPEC.md 6.6). Phone numbers are E.164
 * digits; format them with `formatPhone`.
 */
export const site = {
  name: "Corex Digital Solutions",
  shortName: "Corex",
  tagline: "Business software you can test before you pay",
  description:
    "Business software for schools, hospitals, clinics, hotels, churches, businesses and NGOs in Liberia. Log in to a live demo with sample data before you pay.",
  whatsapp: {
    /** Primary WhatsApp number for wa.me links. */
    primary: "231770021026",
  },
  /** Numbers for calls or WhatsApp, primary first. */
  phones: ["231770021026", "231775178905", "231777352002"],
  /** A Zoho Mail group address that reaches the team (docs/go-live.md, Part 2a). */
  email: { address: "hello@corexlr.com", isPlaceholder: false },
  address: {
    street: "Mechlin Street",
    city: "Monrovia",
    country: "Liberia",
  },
  /** When visitors find somebody in the office, for search engines. In words: contact.ts. */
  officeHours: {
    dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    opens: "09:00",
    closes: "18:00",
  },
  /** Social profiles; the footer shows only the ones that are set (SPEC.md 6.2). */
  social: [] as { label: string; href: string }[],
  foundedYear: 2026,
} as const;
