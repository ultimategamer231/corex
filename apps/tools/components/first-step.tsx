"use client";

import type * as React from "react";
import { useAtStart } from "@/lib/use-step";

/** Shown at the first step of a tool only; later it would stand in the way. */
export function FirstStep({ children }: { children: React.ReactNode }) {
  return <div hidden={!useAtStart()}>{children}</div>;
}
