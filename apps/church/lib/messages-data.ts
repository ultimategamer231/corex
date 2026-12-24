// Reading the lists of messages, and sending text messages through the church's own account.
import { rows } from "@corex/product/queries";
import type { SmsSender } from "@corex/product/sms";
import { cache } from "react";
import { ActionError, dbMessage, must, orNull } from "./action";
import { type Branches, getBranches } from "./branches";
import type { EventRow } from "./events";
import {
  type DueRow,
  KIND,
  type ListKind,
  messageFor,
  type MessageList,
  type Wording,
  withStopLink,
} from "./messages";
import { getSettings } from "./org";
import { COUNTERS, OFFICE } from "./roles";
import { getSession, memberHas, requireRoles } from "./session";
import type { ChurchDb } from "./supabase";
import { givingAccess } from "./giving-access";

/**
 * The office sends everything but pledge reminders: they say who promised how much, so they
 * belong to people who may see giving names (CHU-06).
 */
export async function messageAccess() {
  const [session, giving] = await Promise.all([requireRoles(COUNTERS), givingAccess()]);
  return { ...session, office: memberHas(session.member, OFFICE), pledges: giving.givers };
}

/** The lists that wait, for the menu, the dashboard and the tabs. */
export const messageLists = cache(async (): Promise<MessageList[]> => {
  const [{ supabase, member }, branches] = await Promise.all([getSession(), getBranches()]);
  if (!memberHas(member, OFFICE)) return [];
  const query = supabase.rpc("message_lists");
  return rows(
    await (branches.current ? query.eq("branch_id", branches.current.id) : query),
  ) as MessageList[];
});

export type MessageTextRow = { kind: string; body: string | null; active: boolean };

/** The words of one list, with what an invitation needs to know. Null when it is gone. */
export async function wordingFor(
  supabase: ChurchDb,
  kind: ListKind,
  ref: string | null,
): Promise<(Wording & { name: string | null; branch_id: string | null }) | null> {
  const { orgName: church } = await getSettings();
  if (kind === "broadcast") {
    const found = await supabase
      .from("broadcasts")
      .select("name, body, branch_id")
      .eq("id", ref ?? "")
      .maybeSingle()
      .then(rows);
    return found && { text: found.body, church, name: found.name, branch_id: found.branch_id };
  }
  const own = await supabase
    .from("message_texts")
    .select("body")
    .eq("kind", kind)
    .maybeSingle()
    .then(rows);
  const text = own?.body ?? KIND[kind].text;
  if (kind !== "event") return { text, church, name: null, branch_id: null };
  const event = rows(
    await supabase.rpc("event_list", {
      p_from: orNull<string>(undefined),
      p_until: orNull<string>(undefined),
      p_id: ref ?? "",
    }),
  )[0] as EventRow | undefined;
  return event ? { text, church, event, name: event.name, branch_id: event.branch_id } : null;
}

/** Everybody on one list, by name. */
export function dueQuery(
  supabase: ChurchDb,
  kind: ListKind,
  ref: string | null,
  branch: string | undefined,
) {
  const query = supabase
    .rpc("messages_due", { p_kind: kind, p_ref: ref ?? undefined }, { count: "exact" })
    .order("name")
    .order("person_id")
    .order("ref_id");
  return branch ? query.eq("branch_id", branch) : query;
}

/**
 * Sends one text. It is written down first: if this stops halfway, somebody misses one
 * message and never gets it twice. Null when somebody else already sent it.
 */
export async function sendText(
  supabase: ChurchDb,
  sender: SmsSender,
  kind: ListKind,
  row: DueRow,
  wording: Wording,
): Promise<"sent" | "failed" | null> {
  const body = withStopLink(messageFor(row, wording), sender.address, row.stop_token);
  const { data: id, error } = await supabase.rpc("log_message", {
    p_kind: kind,
    p_ref: orNull(row.ref_id),
    p_person: row.person_id,
    p_channel: "sms",
    p_body: body,
    p_status: "sent",
  });
  if (error) {
    if (error.code === "23505") return null;
    throw new ActionError(dbMessage(error));
  }
  const result = await sender.send(row.phone, body);
  if (result === "failed") must(await supabase.rpc("message_failed", { p_message: id }));
  return result;
}

const AT_ONCE = 5;
/** Protects the church's SMS balance, and fits in the time one request may take. */
export const PER_PRESS = 200;
const TIME_MS = 40_000;

export async function sendTexts(
  supabase: ChurchDb,
  sender: SmsSender,
  kind: ListKind,
  people: DueRow[],
  wording: Wording,
): Promise<{ sent: number; failed: number }> {
  const count = { sent: 0, failed: 0 };
  const stop = Date.now() + TIME_MS;
  for (let i = 0; i < people.length && Date.now() < stop; i += AT_ONCE) {
    const results = await Promise.all(
      people.slice(i, i + AT_ONCE).map((row) => sendText(supabase, sender, kind, row, wording)),
    );
    for (const result of results) if (result) count[result] += 1;
    // A provider that refuses everybody is out of balance or set up wrong.
    if (count.sent === 0 && count.failed >= AT_ONCE) break;
  }
  return count;
}

/** The departments somebody can write to. */
export async function departmentsToWrite(supabase: ChurchDb, branches: Branches) {
  const query = supabase
    .from("departments")
    .select("id, name, branch_id")
    .eq("active", true)
    .order("name")
    .order("id");
  const found = rows(await (branches.current ? query.eq("branch_id", branches.current.id) : query));
  // With every branch in view, two of them can have a choir.
  return found.map((d) => ({
    id: d.id,
    name:
      branches.several && !branches.current
        ? `${d.name}, ${branches.all.find((b) => b.id === d.branch_id)?.name ?? ""}`
        : d.name,
  }));
}
