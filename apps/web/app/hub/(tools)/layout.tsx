import type * as React from "react";
import { HubFrame } from "@/components/hub/hub-frame";
import { hubTools } from "@/lib/hub/catalog";

// Ready-made pages, made again in the background at most every 2 minutes, so a change in
// Corex Admin is on the website within 5 minutes without a new deployment.
export const revalidate = 120;

export default async function HubLayout({ children }: { children: React.ReactNode }) {
  return <HubFrame tools={await hubTools()}>{children}</HubFrame>;
}
