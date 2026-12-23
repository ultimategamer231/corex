"use server";

import { formatPhone } from "@corex/core/phone";
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { cleanSearch } from "@corex/product/search";
import type { SearchHit } from "@corex/ui/shell";
import { getBranches } from "@/lib/branches";
import { memberQuery, type MemberRow } from "@/lib/members";
import { COUNTERS, OFFICE } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { navFor } from "@/lib/shell";
import type { ChurchDb } from "@/lib/supabase";

const MOST = 6;

async function officeHits(supabase: ChurchDb, search: string): Promise<SearchHit[]> {
  const branches = await getBranches();
  const members = rows(
    await memberQuery(supabase, { search, show: "all", today: todayIso(), branches }).limit(MOST),
  ) as MemberRow[];
  return members.map((m) => ({
    kind: "member",
    id: m.id,
    title: m.name,
    detail: [m.number, m.phone ? formatPhone(m.phone) : null].filter(Boolean).join(", "),
    href: `/members/${m.id}`,
  }));
}

/** Names and numbers only, and straight to what they gave. */
async function treasurerHits(supabase: ChurchDb, search: string): Promise<SearchHit[]> {
  const members = rows(await supabase.rpc("member_names", { p_text: search }));
  return members.slice(0, MOST).map((m) => ({
    kind: "member",
    id: m.id,
    title: `${m.first_name} ${m.last_name}`,
    detail: m.number,
    href: `/giving/members/${m.id}`,
  }));
}

/** Top bar search: members, and the pages of somebody's own menu. */
export async function searchAll(text: string): Promise<SearchHit[]> {
  const term = cleanSearch(text);
  if (term.length < 2) return [];
  const { supabase, member } = await getSession();
  if (!memberHas(member, COUNTERS)) return [];
  const pages = navFor(member.roles).filter((n) =>
    n.label.toLowerCase().includes(term.toLowerCase()),
  );
  return [
    ...(memberHas(member, OFFICE)
      ? await officeHits(supabase, term)
      : await treasurerHits(supabase, term)),
    ...pages.map((n) => ({
      kind: "page",
      id: n.href,
      title: n.label,
      detail: "Page",
      href: n.href,
    })),
  ];
}
