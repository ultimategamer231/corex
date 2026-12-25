"use server";

import { cleanSearch } from "@corex/product/search";
import type { SearchHit } from "@corex/ui/shell";
import { getFeatures } from "@/lib/feature-state";
import { DESK } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { navFor } from "@/lib/shell";

/** Top bar search: the pages of somebody's own menu. */
export async function searchAll(text: string): Promise<SearchHit[]> {
  const term = cleanSearch(text);
  if (term.length < 2) return [];
  const { member } = await getSession();
  if (!memberHas(member, DESK)) return [];
  const { on } = await getFeatures();
  return navFor(member.roles, on)
    .filter((n) => n.label.toLowerCase().includes(term.toLowerCase()))
    .map((n) => ({ kind: "page", id: n.href, title: n.label, detail: "Page", href: n.href }));
}
