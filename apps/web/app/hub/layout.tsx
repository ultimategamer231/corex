import type * as React from "react";
import { HubFooter } from "@/components/hub/hub-footer";
import { HubHeader } from "@/components/hub/hub-header";
import { PageMain } from "@/components/site-chrome";
import { WhatsAppButton } from "@/components/whatsapp-button";
import { hubGroups } from "@/content/hub/copy";
import { demoChoices } from "@/lib/demo";
import { hubTools } from "@/lib/hub/catalog";

// Ready-made pages, made again in the background at most every 2 minutes, so a change in
// Corex Admin is on the website within 5 minutes without a new deployment.
export const revalidate = 120;

export default async function HubLayout({ children }: { children: React.ReactNode }) {
  const tools = await hubTools();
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
