import type { ShellNavItem } from "./types";

/** True when `item` matches the current path. Prefix matches stop at a path segment. */
export function isNavItemActive(item: Pick<ShellNavItem, "href" | "exact">, pathname: string) {
  if (item.exact || item.href === "/") return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** Up to four items for the mobile bottom bar: those marked `primary`, else the first four. */
export function bottomBarItems(items: ShellNavItem[]): ShellNavItem[] {
  const primary = items.filter((item) => item.primary);
  return (primary.length > 0 ? primary : items).slice(0, 4);
}

/** Initials for an avatar: first letters of the first two words. */
export function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase());
  return letters.join("") || "?";
}

const TITLES = /^(dr|prof|rev|pastor|bishop|elder|deacon|nurse|mr|mrs|ms|miss|hon|sis|bro)\.?$/i;

/** A person's name for initials: "Dr. Martha Tamba" is MT, not DM. */
export function withoutTitle(name: string): string {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  return rest.length > 0 && TITLES.test(first) ? rest.join(" ") : name;
}

/**
 * Shorter forms of a name for a narrow place, longest first: "Emmanuel S." and "Emmanuel",
 * or with a title "Dr. Samuel K." and "Dr. Kpan". Empty for a single word.
 */
export function shorterNames(name: string): string[] {
  const words = name.trim().split(/\s+/);
  const title = words.length > 1 && TITLES.test(words[0] ?? "") ? words.shift() : undefined;
  const first = words[0] ?? "";
  const last = words.at(-1) ?? "";
  if (words.length < 2) return [];
  const withInitial = `${first} ${last.charAt(0).toUpperCase()}.`;
  return title ? [`${title} ${withInitial}`, `${title} ${last}`] : [withInitial, first];
}
