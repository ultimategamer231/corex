"use server";

import { formatPhone } from "@corex/core/phone";
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import type { SearchHit } from "@corex/ui/shell";
import { cleanSearch } from "@corex/product/search";
import { guestQuery } from "@/lib/guests";
import { MANAGER } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { navFor } from "@/lib/shell";

/** Top bar search for the owner and managers: guests, and the pages of their menu. */
export async function searchAll(text: string): Promise<SearchHit[]> {
  const term = cleanSearch(text);
  if (term.length < 2) return [];
  const { supabase, member } = await getSession();
  if (!memberHas(member, MANAGER)) return [];
  const guests = rows(
    await guestQuery(supabase, { search: term, show: "all", today: todayIso() }).limit(6),
  );
  const pages = navFor(member.roles).filter((n) =>
    n.label.toLowerCase().includes(term.toLowerCase()),
  );
  return [
    ...guests.map((g) => ({
      kind: "guest",
      id: g.id ?? "",
      title: g.name ?? "",
      detail: [g.code, g.phone ? formatPhone(g.phone) : null].filter(Boolean).join(", "),
      href: `/guests/${g.id}`,
    })),
    ...pages.map((n) => ({
      kind: "page",
      id: n.href,
      title: n.label,
      detail: "Page",
      href: n.href,
    })),
  ];
}
