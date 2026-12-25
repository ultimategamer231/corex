export const PRODUCTS = ["school", "clinic", "finance", "loyalty", "church", "hotel"] as const;
export type Product = (typeof PRODUCTS)[number];

/**
 * Migration targets: client products, plus Corex's own `corex_web` schema: `web` (website
 * leads only) or `admin` (website leads, core tables and the Corex Admin app, SPEC-ADMIN.md 2).
 */
export const MIGRATION_TARGETS = [...PRODUCTS, "web", "admin"] as const;
export type MigrationTarget = (typeof MIGRATION_TARGETS)[number];

/**
 * Role given to the first user of a new schema. Each product names its top
 * role differently (SPEC.md 7.1, 8.1, 9.1).
 */
export const FIRST_ADMIN_ROLE: Record<Product, string> = {
  school: "super_admin",
  clinic: "admin",
  finance: "owner",
  loyalty: "owner",
  church: "admin",
  hotel: "admin",
};

/** Roles treated as administrators by the core policies (settings, users, audit log). */
export const ADMIN_ROLES = ["super_admin", "admin", "owner"] as const;
