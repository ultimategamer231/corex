"use client";

import { useState } from "react";

type Props = {
  branches: { id: string; name: string }[];
  /** Branches given before; null means all of them. */
  given?: string[] | null;
  /** Keeps the ids unique when the form is on the page more than once. */
  prefix: string;
};

/** Every branch, or the ones that are ticked. Shown only when there are several. */
export function BranchChoice({ branches, given = [], prefix }: Props) {
  const [scope, setScope] = useState<"all" | "some">(given === null ? "all" : "some");
  if (branches.length < 2) return null;
  const row = "flex min-h-11 cursor-pointer items-center gap-3 text-[15px]";
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-[15px] font-semibold">Works in</legend>
      {(["some", "all"] as const).map((value) => (
        <label key={value} htmlFor={`${prefix}-${value}`} className={row}>
          <input
            type="radio"
            id={`${prefix}-${value}`}
            name="scope"
            value={value}
            checked={scope === value}
            onChange={() => setScope(value)}
            className="size-5 shrink-0 accent-primary"
          />
          {value === "all" ? "Every branch, also new ones" : "These branches"}
        </label>
      ))}
      {scope === "some" ? (
        <div className="ml-8 flex flex-col">
          {branches.map((b) => (
            <label key={b.id} htmlFor={`${prefix}-${b.id}`} className={row}>
              <input
                type="checkbox"
                id={`${prefix}-${b.id}`}
                name="branches"
                value={b.id}
                defaultChecked={given?.includes(b.id) ?? false}
                className="size-[22px] shrink-0 accent-primary"
              />
              {b.name}
            </label>
          ))}
        </div>
      ) : null}
    </fieldset>
  );
}
