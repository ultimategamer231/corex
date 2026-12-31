// What "Needs attention" reads.
import { rows, selectIn } from "@corex/product/queries";
import { words } from "@/words";
import { fieldLabel, type Payload, readPayload } from "./attention";
import { WORK_KINDS, type WorkKind } from "./books/work";
import { momentText } from "./closing";
import { signedFiles } from "./files";
import { invoiceName } from "./invoice-name";
import { type Look } from "./doc-state";
import { readPage } from "./read-page";
import type { Show } from "./show";
import type { FinanceDb } from "./supabase";

const W = words.attention;
const FIELDS =
  "id, kind, payload, state, problem, question, made_name, way, happened_at, clock_wrong, after_closing, settled_name, settled_at, reason, booked_as, devices(name)" as const;
type State = keyof typeof W.states;
export type Work = {
  id: string;
  kind: WorkKind;
  p: Payload;
  state: State;
  problem: string | null;
  who: string;
};
export const LOOK: Record<State, Look> = {
  waiting: "wrong",
  question: "waits",
  booked: "done",
  aside: "quiet",
};
/** "Money in", "Invoice": the names of the kinds as on the device. */
export function kindOf({ kind, p }: Pick<Work, "kind" | "p">): string {
  const names = words.device.waiting.kinds;
  return kind === "money" ? names[p.kind ?? "out"] : names[kind];
}
/** Where it is in the books once it is booked. */
export function placeOf({ id, kind, p }: Pick<Work, "id" | "kind" | "p">): string {
  const places: Record<WorkKind, string> = {
    money: `/transactions/${id}`,
    count: `/accounts/${p.account ?? ""}`,
    contact: `/counterparties/${id}`,
    quote: `/invoices/quotes/${id}`,
    invoice: `/invoices/${id}`,
    payment: `/invoices/payments/${id}`,
    bill: `/bills/${id}`,
    hours: `/hours/${id}`,
    stock_count: `/stock/counts/${id}`,
  };
  return places[kind];
}

/** The names behind the ids: people also when they wait themselves, and accounts. */
async function namesOf(db: FinanceDb, all: Payload[]) {
  const contacts = [...new Set(all.flatMap((p) => p.contact ?? []))];
  const accounts = [
    ...new Set(
      all.flatMap((p) => [p.account ?? [], (p.parts ?? []).map((x) => x.account)].flat(2)),
    ),
  ];
  const [known, waiting, places] = await Promise.all([
    selectIn(contacts, (ids) => db.from("counterparties").select("id, name").in("id", ids)),
    selectIn(contacts, (ids) =>
      db.from("device_entries").select("id, payload").eq("kind", "contact").in("id", ids),
    ),
    selectIn(accounts, (ids) => db.from("accounts").select("id, name, currency").in("id", ids)),
  ]);
  return {
    people: new Map([
      ...waiting.map((w) => [w.id, readPayload(w.payload).name ?? ""] as const),
      ...known.map((k) => [k.id, k.name] as const),
    ]),
    places: new Map(places.map((a) => [a.id, a])),
  };
}
type Names = Awaited<ReturnType<typeof namesOf>>;

/** The amount of a piece of work, in the money it was written down in. */
export function amountOf({ kind, p }: Pick<Work, "kind" | "p">, { places }: Names, show: Show) {
  const place = p.account ? places.get(p.account) : undefined;
  const [minor, currency] =
    kind === "count"
      ? [p.counted, place?.currency]
      : p.total !== undefined && p.total !== null
        ? [p.total, p.currency]
        : [p.amount, place?.currency];
  return typeof minor === "number" && currency ? show.money(minor, currency) : "";
}
const stateOf = (e: { state: string; question: string | null }): State =>
  e.question ? "question" : (e.state as State);
const kindIn = (kind: string): WorkKind => WORK_KINDS.find((k) => k === kind) ?? "money";

/** One page of the work that waits for somebody, or that somebody settled. */
export async function loadWork(db: FinanceDb, settled: boolean, page: number, show: Show) {
  const read = await readPage(page, (from, to) => {
    const query = db.from("device_entries").select(FIELDS, { count: "exact" });
    return (
      settled
        ? query
            .not("settled_at", "is", null)
            .is("question", null)
            .order("settled_at", { ascending: false })
        : query.or("state.eq.waiting,question.not.is.null").order("created_at")
    )
      .order("id")
      .range(from, to);
  });
  const work = read.list.map((e) => ({ e, p: readPayload(e.payload), kind: kindIn(e.kind) }));
  const names = await namesOf(
    db,
    work.map((w) => w.p),
  );
  const list = await Promise.all(
    work.map(async ({ e, p, kind }) => ({
      id: e.id,
      state: stateOf(e),
      kind: kindOf({ kind, p }),
      who: (p.contact ? names.people.get(p.contact) : p.name) ?? "",
      amount: amountOf({ kind, p }, names, show),
      why: e.question ? W.question : e.settled_at ? (e.reason ?? "") : (e.problem ?? ""),
      by: W.writtenBy(e.made_name, e.devices?.name ?? ""),
      at: await momentText(e.happened_at, show),
    })),
  );
  return { ...read, list };
}

/** One piece of work with everything that belongs to it. */
export async function loadPiece(db: FinanceDb, id: string) {
  const e = await db.from("device_entries").select(FIELDS).eq("id", id).maybeSingle().then(rows);
  if (!e) return null;
  const p = readPayload(e.payload);
  const booked = e.booked_as ? readPayload(e.booked_as) : null;
  const invoices = (p.uses ?? []).map((u) => u.invoice);
  const [names, photos, paid] = await Promise.all([
    namesOf(db, booked ? [p, booked] : [p]),
    db.from("device_photos").select("id, file_id").eq("work_id", id).order("id").then(rows),
    selectIn(invoices, (ids) =>
      db
        .from("sales_invoices")
        .select("id, number, prefix, series, old_number, currency")
        .in("id", ids),
    ),
  ]);
  const kind = kindIn(e.kind);
  return {
    ...e,
    kind,
    p,
    booked,
    names,
    look: stateOf(e),
    title: kindOf({ kind, p }),
    who: (p.contact ? names.people.get(p.contact) : p.name) ?? "",
    files: await signedFiles(photos.flatMap((f) => f.file_id ?? [])),
    photosWait: photos.filter((f) => !f.file_id).length,
    invoices: new Map(paid.map((i) => [i.id, { name: invoiceName(i), currency: i.currency }])),
  };
}
export type Piece = NonNullable<Awaited<ReturnType<typeof loadPiece>>>;

/** What two people wrote in the same field (FIN-41), one page at a time. */
export async function loadConflicts(db: FinanceDb, page: number, show: Show) {
  const read = await readPage(page, (from, to) =>
    db
      .from("field_conflicts")
      .select("id, record, record_id, field, kept, kept_name, offered, offered_name, created_at", {
        count: "exact",
      })
      .is("settled_at", null)
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  const ids = (record: string) =>
    read.list.filter((c) => c.record === record).map((c) => c.record_id);
  const values = (field: string) =>
    read.list
      .filter((c) => c.field === field)
      .flatMap((c) => [c.kept, c.offered])
      .filter((v): v is string => typeof v === "string");
  const [contacts, items, taxes, accounts] = await Promise.all([
    selectIn(ids("contact"), (x) => db.from("counterparties").select("id, name").in("id", x)),
    selectIn(ids("item"), (x) => db.from("items").select("id, name").in("id", x)),
    selectIn(values("tax"), (x) => db.from("taxes").select("id, name").in("id", x)),
    selectIn(values("account"), (x) => db.from("accounts").select("id, name").in("id", x)),
  ]);
  const names = new Map([...contacts, ...items, ...taxes, ...accounts].map((r) => [r.id, r.name]));
  const text = (field: string, value: unknown): string => {
    if (value === null || value === "") return W.empty;
    if (field === "remind") return value ? words.contacts.remindYes : words.contacts.remindNo;
    if (field === "active") return value ? W.active.yes : W.active.no;
    if (field === "type")
      return words.contacts.kinds[value as keyof typeof words.contacts.kinds] ?? W.empty;
    if (field === "price") {
      const { minor, currency } = value as { minor: number; currency: string };
      return show.money(minor, currency);
    }
    const plain = typeof value === "string" ? value : JSON.stringify(value);
    return field === "tax" || field === "account" ? (names.get(plain) ?? plain) : plain;
  };
  return {
    ...read,
    list: await Promise.all(
      read.list.map(async (c) => ({
        id: c.id,
        title: W.conflict(fieldLabel(c.field) ?? c.field, names.get(c.record_id) ?? ""),
        href:
          c.record === "contact"
            ? `/counterparties/${c.record_id}`
            : `/invoices/items/${c.record_id}`,
        kept: text(c.field, c.kept),
        keptBy: c.kept_name,
        offered: text(c.field, c.offered),
        offeredBy: c.offered_name,
        at: await momentText(c.created_at, show),
      })),
    ),
  };
}
