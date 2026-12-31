import { notFound } from "next/navigation";
import { type PartId, partState } from "./parts";
import { MANAGER, READERS } from "./roles";
import { memberHas, requireRoles, type Session } from "./session";

/** The door of a page that belongs to a part: `office` may change something, `only` reads old records. */
export async function requirePartPage(
  part: PartId,
): Promise<Session & { office: boolean; only: boolean }> {
  const [session, state] = await Promise.all([requireRoles(READERS), partState(part)]);
  if (state === "off") notFound();
  const only = state === "read";
  return { ...session, office: !only && memberHas(session.member, MANAGER), only };
}
