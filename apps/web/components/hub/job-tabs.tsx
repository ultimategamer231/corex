"use client";

import { Tabs } from "radix-ui";
import type * as React from "react";

/** "What do you need to keep track of?": one job open at a time, all of them in the page. */
export function JobTabs({
  label,
  jobs,
}: {
  label: string;
  jobs: { id: string; name: string; panel: React.ReactNode }[];
}) {
  return (
    <Tabs.Root defaultValue={jobs[0]?.id}>
      <Tabs.List aria-label={label} className="mt-8 flex flex-wrap gap-x-11 gap-y-1">
        {jobs.map((job) => (
          <Tabs.Trigger
            key={job.id}
            value={job.id}
            className="relative min-h-13 cursor-pointer pt-2.5 pb-3 text-left font-display text-[clamp(22px,2.2vw,28px)] leading-tight font-bold tracking-[-0.02em] text-ink-soft transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-[5px] after:origin-left after:scale-x-0 after:bg-accent after:transition-transform after:duration-200 after:ease-out-soft hover:text-primary-dark data-[state=active]:text-primary-dark data-[state=active]:after:scale-x-100"
          >
            {job.name}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {jobs.map((job) => (
        <Tabs.Content
          key={job.id}
          value={job.id}
          forceMount
          className="mt-[clamp(32px,4vw,56px)] data-[state=inactive]:hidden"
        >
          {job.panel}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
