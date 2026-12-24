import type * as React from "react";
import { HubFrame } from "@/components/hub/hub-frame";
import { codeTools } from "@/content/hub/tools";

/**
 * Pages behind a secret link. They are made on every visit, so their menu does not ask the
 * database: when it is down, the page can still say so in its own frame.
 */
export default function HubLinkLayout({ children }: { children: React.ReactNode }) {
  return <HubFrame tools={codeTools}>{children}</HubFrame>;
}
