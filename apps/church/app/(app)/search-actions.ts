"use server";

import { formatPhone } from "@corex/core/phone";
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { cleanSearch } from "@corex/product/search";
import type { SearchHit } from "@corex/ui/shell";
import { getBranches } from "@/lib/branches";
import { memberQuery, type MemberRow } from "@/lib/members";
import { OFFICE } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { navFor } from "@/lib/shell";

/** Top bar search for the office: members, and the pages of their menu. */
export async function searchAll(text: string): Promise<SearchHit[]> {
  const term = cleanSearch(text);
  if (term.length < 2) return [];
  const { supabase, member } = await getSession();
  if (!memberHas(member, OFFICE)) return [];
  const branches = await getBranches();
  const members = rows(
    await memberQuery(supabase, { search: term, show: "all", today: todayIso(), branches }).limit(
      6,
    ),
  ) as MemberRow[];
  const pages = navFor(member.roles).filter((n) =>
    n.label.toLowerCase().includes(term.toLowerCase()),
  );
  return [
    ...members.map((m) => ({
      kind: "member",
      id: m.id,
      title: m.name,
      detail: [m.number, m.phone ? formatPhone(m.phone) : null].filter(Boolean).join(", "),
      href: `/members/${m.id}`,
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
