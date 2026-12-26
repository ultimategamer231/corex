import Link from "next/link";
import type * as React from "react";

/** A link that loads nothing ahead: data costs money on a phone (TOOL-02). */
export function ToolLink(props: Omit<React.ComponentProps<typeof Link>, "prefetch">) {
  return <Link prefetch={false} {...props} />;
}
