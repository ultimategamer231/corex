"use client";

import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import { useId } from "react";
import { type Choice, options } from "@/components/money/options";
import { words } from "@/words";

const W = words.labels;

export type ProjectChoice = Choice & {
  /** Where this project belongs, chosen with it. */
  branch: string | null;
  /** Who pays for it. */
  customer: string | null;
  /** A cost that several projects pay together (FIN-61). Only for costs. */
  shared?: true;
};
/** Empty lists: this business does not use them, and no form asks. */
export type Labels = { projects: ProjectChoice[]; branches: Choice[] };
export type LabelOf = { project?: string | null; branch?: string | null };

/** For income, hours and goods, which always belong to one project. */
export const withoutShared = (labels: Labels): Labels => ({
  ...labels,
  projects: labels.projects.filter((p) => !p.shared),
});

export const usesLabels = (labels: Labels) =>
  labels.projects.length > 0 || labels.branches.length > 0;

/** A project brings its branch with it, unless one is chosen already. */
export function withProject<T extends LabelOf>(line: T, id: string | null, labels: Labels): T {
  const branch = labels.projects.find((p) => p.id === id)?.branch ?? null;
  return { ...line, project: id, branch: line.branch ?? branch };
}

/** What all lines have; undefined when they differ. */
function common(lines: readonly LabelOf[], key: keyof LabelOf) {
  const all = new Set(lines.map((l) => l[key] ?? null));
  return all.size === 1 ? [...all][0] : undefined;
}

/** What is chosen stays to be seen, also when it is finished or not in use any more. */
const known = (
  list: readonly Choice[],
  id: string | null | undefined,
  key: "project" | "branch",
) =>
  !id || list.some((c) => c.id === id)
    ? list
    : [...list, { id, name: key === "project" ? W.goneProject : W.goneBranch }];

/** The project and the branch of a whole document: a choice counts for every line of it. */
export function LabelsOfAll<T extends LabelOf>({
  labels,
  lines,
  onChange,
}: {
  labels: Labels;
  lines: T[];
  onChange: (lines: T[]) => void;
}) {
  const id = useId();
  const field = (key: "project" | "branch") => {
    const list = key === "project" ? labels.projects : labels.branches;
    if (list.length === 0) return null;
    const value = common(lines, key);
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={`${id}${key}`}>{W[key]}</Label>
        <Select
          id={`${id}${key}`}
          disabled={lines.length === 0}
          value={value === undefined ? "several" : (value ?? "")}
          onChange={(e) => {
            const chosen = e.target.value || null;
            onChange(
              lines.map((l) =>
                key === "project" ? withProject(l, chosen, labels) : { ...l, branch: chosen },
              ),
            );
          }}
        >
          {value === undefined && lines.length > 0 ? (
            <option value="several" disabled>
              {W.several}
            </option>
          ) : null}
          <option value="">{key === "project" ? W.noProject : W.noBranch}</option>
          {options(known(list, value, key))}
        </Select>
      </div>
    );
  };
  return (
    <>
      {field("project")}
      {field("branch")}
    </>
  );
}

/** The two choices of one line. `n`: its number, for the names of the fields. */
export function LabelsOfLine<T extends LabelOf>({
  labels,
  line,
  n,
  onChange,
}: {
  labels: Labels;
  line: T;
  n: number;
  onChange: (line: T) => void;
}) {
  return (["project", "branch"] as const).map((key) => {
    const list = key === "project" ? labels.projects : labels.branches;
    if (list.length === 0) return null;
    return (
      <div key={key} className="min-w-0">
        <span aria-hidden="true" className="mb-1 block text-sm font-medium">
          {W[key]}
        </span>
        <Select
          aria-label={W.ofLine(W[key], n)}
          value={line[key] ?? ""}
          onChange={(e) => {
            const chosen = e.target.value || null;
            onChange(
              key === "project" ? withProject(line, chosen, labels) : { ...line, branch: chosen },
            );
          }}
        >
          <option value="">{key === "project" ? W.noProject : W.noBranch}</option>
          {options(known(list, line[key], key))}
        </Select>
      </div>
    );
  });
}
