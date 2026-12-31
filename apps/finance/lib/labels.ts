// The project and the branch or department of an amount (FIN-53): what the forms offer, and how a
// document says what it has.
import { selectAll } from "@corex/product/queries";
import type { Labels } from "@/components/labels/fields";
import { words } from "@/words";
import { partState } from "./parts";
import type { FinanceDb } from "./supabase";

const W = words.labels;
type Label = { project_id: string | null; branch_id: string | null };

/** Whether these parts are in use at all. */
export async function labelParts() {
  const [projects, branches] = await Promise.all([partState("projects"), partState("branches")]);
  return { projects: projects === "on", branches: branches === "on" };
}

/**
 * The choices of a form. `keep`: what a draft has already, also when it is finished or not in use.
 * `costs`: also what several projects pay together (FIN-61), which only a cost can be.
 */
export async function loadLabels(
  db: FinanceDb,
  keep: (string | null)[] = [],
  { costs = false } = {},
): Promise<Labels> {
  const on = await labelParts();
  const kept = (id: string) => keep.includes(id);
  const [projects, branches] = await Promise.all([
    on.projects
      ? selectAll((from, to) =>
          db
            .from("projects")
            .select("id, name, code, state, branch_id, contact_id, kind")
            .in("kind", costs ? ["project", "shared"] : ["project"])
            .order("name")
            .order("id")
            .range(from, to),
        )
      : [],
    on.branches ? loadBranches(db) : [],
  ]);
  return {
    projects: projects
      .filter((p) => p.state === "open" || kept(p.id))
      .map((p) => ({
        id: p.id,
        name: p.code ? `${p.name} (${p.code})` : p.name,
        branch: p.branch_id,
        customer: p.contact_id,
        ...(p.kind === "shared" ? { shared: true as const, group: words.shared.group } : {}),
      })),
    branches: branchChoices(branches.filter((b) => b.active || kept(b.id))),
  };
}

export const loadBranches = (db: FinanceDb) =>
  selectAll((from, to) =>
    db
      .from("branches")
      .select("id, kind, name, parent_id, note, active")
      .order("name")
      .order("id")
      .range(from, to),
  );
export type Branch = Awaited<ReturnType<typeof loadBranches>>[number];

/** Departments under the branch they are part of. */
export const branchChoices = (list: Pick<Branch, "id" | "name" | "parent_id">[]) =>
  list.map(({ id, name, parent_id }) => {
    const group = list.find((b) => b.id === parent_id)?.name;
    return { id, name, ...(group ? { group } : {}) };
  });

/** The names of what the lines of a document have, once each. */
export async function namesOf(db: FinanceDb, lines: Label[]) {
  const once = (ids: (string | null)[]) => [...new Set(ids)];
  const [projects, branches] = [
    once(lines.map((l) => l.project_id)),
    once(lines.map((l) => l.branch_id)),
  ];
  const real = (ids: (string | null)[]) => ids.flatMap((id) => id ?? []);
  const [p, b] = await Promise.all([
    real(projects).length === 0
      ? []
      : db
          .from("projects")
          .select("id, name")
          .in("id", real(projects).slice(0, 200))
          .then(({ data }) => data ?? []),
    real(branches).length === 0
      ? []
      : db
          .from("branches")
          .select("id, name")
          .in("id", real(branches).slice(0, 200))
          .then(({ data }) => data ?? []),
  ]);
  const name = new Map([...p, ...b].map((x) => [x.id, x.name]));
  return {
    projects: real(projects).map((id) => ({ id, name: name.get(id) ?? "" })),
    branches: real(branches).map((id) => ({ id, name: name.get(id) ?? "" })),
    /** What all lines have; undefined when they differ. */
    project: projects.length === 1 ? projects[0] : undefined,
    branch: branches.length === 1 ? branches[0] : undefined,
    name: (id: string | null) => (id && name.get(id)) ?? null,
  };
}
export type LabelNames = Awaited<ReturnType<typeof namesOf>>;

/** "Road, Workshop", for one line. */
export const lineLabel = (names: Pick<LabelNames, "name">, line: Label) =>
  [names.name(line.project_id), names.name(line.branch_id)].filter(Boolean).join(", ");

/** What was there before a change, in words. */
export function wasText(names: Pick<LabelNames, "name">, was: unknown): string {
  const list = (Array.isArray(was) ? was : []) as {
    project: string | null;
    branch: string | null;
  }[];
  const texts = list.map(
    (x) => lineLabel(names, { project_id: x.project, branch_id: x.branch }) || W.wasNothing,
  );
  return [...new Set(texts)].join("; ");
}
