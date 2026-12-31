"use client";

import { Select } from "@corex/ui/components/select";
import { useState } from "react";
import { FormField } from "@/components/action-form";
import { options } from "@/components/money/options";
import { words } from "@/words";
import { type Labels, withProject } from "./fields";

const W = words.labels;

/** Project and branch of a whole document, in a form of their own. */
export function PlaceFields({
  labels,
  project,
  branch,
}: {
  labels: Labels;
  project: string | null;
  branch: string | null;
}) {
  const [now, setNow] = useState({ project, branch });
  return (
    <>
      {labels.projects.length > 0 ? (
        <FormField name="project" label={W.project}>
          <Select
            value={now.project ?? ""}
            onChange={(e) => setNow(withProject(now, e.target.value || null, labels))}
          >
            <option value="">{W.noProject}</option>
            {options(labels.projects)}
          </Select>
        </FormField>
      ) : null}
      {labels.branches.length > 0 ? (
        <FormField name="branch" label={W.branch}>
          <Select
            value={now.branch ?? ""}
            onChange={(e) => setNow({ ...now, branch: e.target.value || null })}
          >
            <option value="">{W.noBranch}</option>
            {options(labels.branches)}
          </Select>
        </FormField>
      ) : null}
    </>
  );
}
