import type * as React from "react";
import { hub, hubGroups } from "@/content/hub/copy";
import type { HubType } from "@/lib/hub/types";
import { Breadcrumb } from "../breadcrumb";
import { Container } from "../layout";
import { Diagonals } from "./art";

/** "Business Hub / Calculators / Loan repayment calculator". */
export function ToolTrail({ type, title }: { type: HubType; title: string }) {
  const group = hubGroups.find((g) => g.type === type);
  return (
    <Breadcrumb
      tone="dark"
      shortOnPhone
      items={[
        { label: hub.name, href: hub.path },
        ...(group ? [{ label: group.title, href: `${hub.path}#${group.id}` }] : []),
        { label: title },
      ]}
    />
  );
}

/** The dark top of a tool's page. The tool itself overlaps its lower edge. */
export function ToolHero({
  type,
  title,
  heading,
  children,
}: {
  type: HubType;
  title: string;
  heading: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="dark-surface relative overflow-hidden bg-primary-dark text-white print:hidden">
      <Diagonals />
      <Container className="relative pt-4 pb-[clamp(200px,20vw,260px)]">
        <ToolTrail type={type} title={title} />
        <h1 className="mt-[clamp(16px,3vw,36px)] max-w-[640px] text-[clamp(38px,5vw,66px)] leading-[1.02] font-extrabold tracking-[-0.035em] [word-spacing:0.06em]">
          {heading}
        </h1>
        {children}
      </Container>
    </section>
  );
}
