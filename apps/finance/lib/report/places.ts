// What each project, branch or department earned and cost (FIN-53). All of them together, with what has
// no label, are the whole business.
import { rows, selectAll } from "@corex/product/queries";
import { words } from "@/words";
import { base, buildSheet, behind, type ReportContext, howOf } from "../reports";
import { isPlaces, type PlaceKind, reportName, resultWords } from "../report-request";
import type { FinanceDb } from "../supabase";
import { fileName, money, type Row, type Sheet } from "./sheet";
import type { Source } from "./source";

const W = words.reports;
export const NO_PLACE = "none";

export type Place = { id: string; name: string; parent: string | null };
/** Every project, finished ones too, or every branch followed by its departments. */
export async function placesOf(db: FinanceDb, kind: PlaceKind): Promise<Place[]> {
  if (kind === "projects")
    return (
      await selectAll((from, to) =>
        db
          .from("projects")
          .select("id, name")
          .eq("kind", "project")
          .order("name")
          .order("id")
          .range(from, to),
      )
    ).map((p) => ({ ...p, parent: null }));
  const all = await selectAll((from, to) =>
    db.from("branches").select("id, name, parent_id").order("name").order("id").range(from, to),
  );
  const list = all.map((b) => ({ id: b.id, name: b.name, parent: b.parent_id }));
  return list
    .filter((b) => b.parent === null)
    .flatMap((b) => [b, ...list.filter((d) => d.parent === b.id)]);
}
export const noPlace = (kind: PlaceKind) =>
  kind === "projects" ? words.labels.noProject : words.labels.noBranch;

/** For the choice above the report: departments say which branch they are part of. */
export const placeChoices = async (db: FinanceDb, kind: PlaceKind) => {
  const all = await placesOf(db, kind);
  return [
    ...all.map(({ id, name, parent }) => {
      const of = all.find((p) => p.id === parent)?.name;
      return { id, name: of ? `${of}: ${name}` : name };
    }),
    { id: NO_PLACE, name: noPlace(kind) },
  ];
};

/** The name for a page about one of them; null when there is no such project or branch. */
export async function placeName(db: FinanceDb, kind: PlaceKind, id: string) {
  if (id === NO_PLACE) return noPlace(kind);
  const found = await (kind === "projects" ? db.from("projects") : db.from("branches"))
    .select("name")
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  return found?.name ?? null;
}

type Read = Source["profitAndLoss"];
/** Income and costs by account for each place; what has no label is under "none". */
async function byPlace(db: FinanceDb, kind: PlaceKind, ...[p, basis]: Parameters<Read>) {
  const list = await selectAll((from, to) =>
    db
      .rpc("profit_by_place", {
        p_from: p.from,
        p_to: p.to,
        p_basis: basis,
        p_by: kind === "projects" ? "project" : "branch",
      })
      .order("place_id")
      .order("account_id")
      .range(from, to),
  );
  const places = new Map<string, Map<string, number>>();
  for (const l of list) {
    // The database gives nothing for what has no label; the types do not know that.
    const id = (l.place_id as string | null) ?? NO_PLACE;
    const accounts = places.get(id) ?? new Map<string, number>();
    accounts.set(l.account_id, Number(l.amount));
    places.set(id, accounts);
  }
  return places;
}
/** A branch holds the figures of its departments. */
const withParts = (
  places: Map<string, Map<string, number>>,
  id: string,
  all: Place[],
): Map<string, number> => {
  const sums = new Map<string, number>();
  for (const one of [id, ...all.filter((p) => p.parent === id).map((p) => p.id)])
    for (const [account, amount] of places.get(one) ?? [])
      sums.set(account, (sums.get(account) ?? 0) + amount);
  return sums;
};

/** Profit by project or by branch: all of them in a list, or the profit and loss of one. */
export async function placesSheet(db: FinanceDb, c: ReportContext): Promise<Sheet | null> {
  const { request, source, show } = c;
  const { kind, period, basis, place } = request;
  if (!isPlaces(kind)) return null;
  const all = await placesOf(db, kind);
  if (place) {
    const name = place === NO_PLACE ? noPlace(kind) : all.find((p) => p.id === place)?.name;
    if (!name) return null;
    const own: Source = {
      ...source,
      profitAndLoss: async (...asked) => withParts(await byPlace(db, kind, ...asked), place, all),
    };
    const sheet = await buildSheet({ ...c, source: own });
    return (
      sheet && {
        ...sheet,
        title: name,
        slug: fileName(`${reportName(kind, c.business.kind)} ${name}`),
      }
    );
  }
  const [places, chart] = await Promise.all([byPlace(db, kind, period, basis), source.chart()]);
  const income = new Set(chart.filter((a) => a.type === "income").map((a) => a.id));
  const sums = (accounts: Map<string, number>) => {
    let [came, went] = [0, 0];
    for (const [id, amount] of accounts)
      if (income.has(id)) came += amount;
      else went += amount;
    return [came, went] as const;
  };
  const query = (id: string) =>
    `/reports/${kind}?${new URLSearchParams({
      period: "own",
      from: period.from,
      to: period.to,
      basis,
      place: id,
    }).toString()}`;
  const row = (id: string, name: string, accounts: Map<string, number>): Row => {
    const [came, went] = sums(accounts);
    return {
      look: "line",
      cells: [name, money(came), money(went), money(came - went)],
      links: [query(id), null, null, behind({ ...request, place: id }, null, period)],
    };
  };
  const list = all.flatMap((p) => {
    const accounts = withParts(places, p.id, all);
    return accounts.size > 0 ? [row(p.id, p.parent ? W.partOf(p.name) : p.name, accounts)] : [];
  });
  const without = places.get(NO_PLACE);
  if (without) list.push(row(NO_PLACE, noPlace(kind), without));
  const [came, went] = [...places.values()]
    .map(sums)
    .reduce(([a, b], [x, y]) => [a + x, b + y] as const, [0, 0] as const);
  return {
    ...base(c, {
      when: W.between(show.day(period.from), show.day(period.to)),
      how: howOf(c),
    }),
    columns: [
      { label: kind === "projects" ? words.labels.project : words.labels.branch, kind: "text" },
      { label: W.income, kind: "money", wide: true },
      { label: W.costs, kind: "money", wide: true },
      { label: resultWords(c.business.kind).good, kind: "money" },
    ],
    rows: list,
    foot:
      list.length > 0
        ? [
            {
              look: "result",
              cells: [W.wholeBusiness, money(came), money(went), money(came - went)],
            },
          ]
        : [],
    list: true,
  };
}
