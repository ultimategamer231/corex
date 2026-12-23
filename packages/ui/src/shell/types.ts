import type * as React from "react";

export type ShellNavItem = {
  href: string;
  label: string;
  /** A shorter label for the phone's bottom bar, where space is tight (for example "Billing"). */
  shortLabel?: string;
  /** Icon element, for example `<LayoutDashboard />`. Elements can be passed from Server Components. */
  icon: React.ReactNode;
  /** Shown in the mobile bottom bar (up to four). Other items go under "More". */
  primary?: boolean;
  /** Active only on an exact path match (use for the dashboard root). */
  exact?: boolean;
  /** Heading this item sits under in the sidebar, for example "Money". */
  group?: string;
  /** What waits there for this person: a count and what it counts, for screen readers. */
  waiting?: { count: number; label: string };
};

export type ShellOrg = {
  /** From the schema's `settings.org_name` (CORE-01). */
  name: string;
  /** Public URL of the logo from `settings.logo_path`, if any. */
  logoUrl?: string | null;
  /** Show the Corex logo beside the name (public demos, which have no logo of their own). */
  corexBrand?: boolean;
};

export type ShellUser = {
  displayName: string;
  /** Human-readable role, for example "Registrar". */
  roleLabel: string;
};
