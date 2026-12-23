import { formatPhone } from "@corex/core/phone";
import { renderMemberCardsPdf } from "@corex/pdf";
import { appAddress } from "@corex/product/address";
import { todayIso } from "@corex/product/format";
import { pdfResponse } from "@corex/product/pdf";
import { qrPath } from "@corex/product/qr";
import { selectAll, selectIn } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getBranches } from "@/lib/branches";
import { cardLink } from "@/lib/cards";
import { isShow, memberQuery, type MemberRow } from "@/lib/members";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** More than this takes too long for one file. */
const MAX_CARDS = 1000;

/** Member cards as a PDF: one member (`member`), or the list as it is on the screen. */
export async function GET(request: Request) {
  const { supabase } = await requireRoles(OFFICE);
  const params = new URL(request.url).searchParams;
  const settings = await getSettings();
  const one = params.get("member");
  let ids: string[];
  if (one) {
    if (!z.uuid().safeParse(one).success) notFound();
    ids = [one];
  } else {
    const show = params.get("show");
    const filter = {
      search: params.get("q") ?? "",
      show: isShow(show) ? show : ("all" as const),
      today: todayIso(settings.timezone),
      branches: await getBranches(),
    };
    const list = await selectAll<MemberRow>((from, to) =>
      memberQuery(supabase, filter)
        .range(from, to)
        .then((r) => r as { data: MemberRow[]; error: null }),
    );
    ids = list.map((m) => m.id);
  }
  if (ids.length > MAX_CARDS)
    return new Response(
      `These are ${ids.length.toLocaleString("en-US")} cards. Choose at most 1,000 at a time, for example only the new members.`,
      { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );
  const found = await selectIn(ids, (group) =>
    supabase
      .from("members")
      .select("id, first_name, last_name, number, code")
      .in("id", group)
      .is("erased_at", null),
  );
  if (found.length === 0) notFound();
  const address = await appAddress();
  const place = new Map(ids.map((id, i) => [id, i]));
  const pdf = await renderMemberCardsPdf({
    org: { orgName: settings.orgName, phone: settings.phone ? formatPhone(settings.phone) : null },
    cards: found
      .sort((a, b) => (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0))
      .map((m) => ({
        name: `${m.first_name} ${m.last_name}`,
        number: m.number,
        qr: qrPath(cardLink(address, m.code)),
      })),
  });
  return pdfResponse(pdf, one ? `card-${found[0]?.number}.pdf` : "member-cards.pdf");
}
