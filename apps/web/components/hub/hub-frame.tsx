import type * as React from "react";
import { HubFooter } from "@/components/hub/hub-footer";
import { HubHeader } from "@/components/hub/hub-header";
import { PageMain } from "@/components/site-chrome";
import { WhatsAppButton } from "@/components/whatsapp-button";
import { hubGroups } from "@/content/hub/copy";
import { demoChoices } from "@/lib/demo";
import type { HubTool } from "@/lib/hub/types";

/** The hub's own header and footer around a page. */
export function HubFrame({ tools, children }: { tools: HubTool[]; children: React.ReactNode }) {
  // A type without a tool has no place in the menu.
  const nav = hubGroups
    .map(({ id, title, text, type }) => ({
      id,
      title,
      text,
      slugs: tools.filter((tool) => tool.type === type).map((tool) => tool.slug),
    }))
    .filter((item) => item.slugs.length > 0);
  return (
    <>
      <HubHeader nav={nav} demos={demoChoices()} />
      <PageMain>{children}</PageMain>
      <HubFooter nav={nav} />
      <WhatsAppButton />
    </>
  );
}
