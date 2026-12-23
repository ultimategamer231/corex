import { todayIso } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { TabLinks } from "@corex/ui/components/tab-links";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Door, type DoorView } from "@/components/door";
import { getBranches } from "@/lib/branches";
import type { DoorService } from "@/lib/door";
import { getSettings } from "@/lib/org";
import { DOOR, isUsherOnly, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "At the door" };

const VIEWS = { "": "in", guests: "guests", today: "today" } as const;

/**
 * Three addresses with the same content, so each one works alone on a phone without
 * internet.
 */
export default async function DoorPage({
  params,
  searchParams,
}: {
  params: Promise<{ view?: string[] }>;
  searchParams: Promise<{ card?: string; service?: string }>;
}) {
  const { supabase, member } = await requireRoles(DOOR);
  const [{ view = [] }, query, settings, branches] = await Promise.all([
    params,
    searchParams,
    getSettings(),
    getBranches(),
  ]);
  const key = view.join("/");
  if (!Object.hasOwn(VIEWS, key)) notFound();
  const show: DoorView = VIEWS[key as keyof typeof VIEWS];

  // The office can also check in people for an earlier service, from a paper list.
  const earlier =
    query.service && z.uuid().safeParse(query.service).success && memberHas(member, OFFICE)
      ? await supabase
          .from("service_totals")
          .select("id, name, service_date, starts_at, members, guests, branch_id")
          .eq("id", query.service)
          .lte("service_date", todayIso(settings.timezone))
          .maybeSingle()
          .then(rows)
      : null;
  const branch =
    branches.all.find((b) => b.id === earlier?.branch_id) ?? branches.current ?? branches.all[0];
  if (!branch) notFound();
  const today = todayIso(settings.timezone);
  const planned = rows(await supabase.rpc("door_services", { p_branch: branch.id }));
  const list = earlier ? [earlier] : planned;
  const [people, services] = await Promise.all([
    selectAll((from, to) => supabase.rpc("door_list", { p_branch: branch.id }).range(from, to)),
    Promise.all(
      list.map(async (s): Promise<DoorService> => {
        const id = s.id ?? "";
        const date = s.service_date ?? today;
        const [present, guests] =
          date > today
            ? [[], []]
            : await Promise.all([
                selectAll((from, to) =>
                  supabase.rpc("door_present", { p_service: id }).range(from, to),
                ),
                selectAll((from, to) =>
                  supabase.rpc("door_guests", { p_service: id }).range(from, to),
                ),
              ]);
        return {
          id,
          name: s.name ?? "",
          date,
          time: (s.starts_at ?? "").slice(0, 5),
          members: s.members ?? 0,
          guests: s.guests ?? 0,
          present: present.map((p) => ({ id: p.member_id, at: p.checked_in_at, mine: p.mine })),
          guestList: guests.map((g) => ({ id: g.id, name: g.name, at: g.came_at })),
        };
      }),
    ),
  ]);
  const suffix = earlier ? `?service=${earlier.id}` : "";
  return (
    <>
      {isUsherOnly(member.roles) ? null : (
        <TabLinks
          label="At the door"
          className="mb-5"
          tabs={[
            { href: `/door${suffix}`, label: "Check in", active: show === "in" },
            { href: `/door/guests${suffix}`, label: "Guests", active: show === "guests" },
            { href: `/door/today${suffix}`, label: "Who is in", active: show === "today" },
          ]}
        />
      )}
      <Door
        key={branch.id}
        view={show}
        branch={{ id: branch.id, name: branches.several ? branch.name : null }}
        services={services}
        people={people}
        timezone={settings.timezone}
        earlier={Boolean(earlier)}
        card={query.card}
        office={memberHas(member, OFFICE)}
      />
    </>
  );
}
